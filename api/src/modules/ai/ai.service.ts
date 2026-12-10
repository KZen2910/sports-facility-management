import { AppError } from "../../lib/errors";
import { reportError } from "../../lib/errorReporter";
import { logger } from "../../lib/logger";
import { AiLoopError, runToolLoop } from "./ai.loop";
import { logAiTurn } from "./ai.log";
import { buildMessages } from "./ai.prompt";
import type { ProposalStore } from "./ai.proposals";
import { type Audience, type AiQuota, type QuotaView } from "./ai.quota";
import { type AiReply, buildReply } from "./ai.response";
import type { ChatMessage } from "./ai.schema";
import { AI_GUEST_BUDGET_SHARE_PERCENT } from "./ai.config";
import { costMicroUsd, recordUsage, todayUsage } from "./ai.usage";
import type { ModelClient } from "./model/model-client";
import { toolsFor } from "./tools/registry";

// Cổng và điều phối một lượt hỏi (design ai-assistant 2.9): AI bật? → ngân sách ngày (tổng, và phần
// của vãng lai) → lượt ngày → GIỮ lượt → vòng lặp tool → ghi chi phí → dựng câu trả lời; lỗi ở bất kỳ
// đâu sau khi giữ thì TRẢ LẠI lượt. Giữ trước (không trừ sau) để request song song không cùng lọt qua
// khi chỉ còn 1 lượt.

export type AiPrincipal =
  { kind: "guest"; key: string } | { kind: "customer"; userId: number; key: string };

export type AiStatusReason = "OFF" | "ROLE" | "BUDGET";
export type AiStatus = {
  available: boolean;
  reason: AiStatusReason | null;
  quota: QuotaView | null;
};

export type AiServiceDeps = {
  // null = AI tắt (thiếu key hoặc AI_ENABLED=false): mọi lượt trả 503 OFF, không gọi mạng
  client: ModelClient | null;
  proposals: ProposalStore;
  quota: AiQuota;
  budgetMicroUsd: number;
  now?: () => Date;
};

export type AskResult = { data: AiReply; meta: { quota: QuotaView } };

const audienceOf = (p: AiPrincipal): Audience => p.kind;

export const aiUnavailable = (reason: "OFF" | "BUDGET" | "UPSTREAM") =>
  new AppError(503, "AI_UNAVAILABLE", "Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé", {
    reason,
  });

export const createAiService = (deps: AiServiceDeps) => {
  const nowOf = deps.now ?? (() => new Date());

  // Hết ngân sách: tổng ngày hết thì mọi người; phần của vãng lai (40%) hết thì chỉ vãng lai (M-1)
  const guestBudgetMicroUsd = Math.floor(
    (deps.budgetMicroUsd * AI_GUEST_BUDGET_SHARE_PERCENT) / 100,
  );
  const overBudget = async (audience: Audience, now: Date): Promise<boolean> => {
    const used = await todayUsage(now);
    if (used.total >= deps.budgetMicroUsd) return true;
    return audience === "guest" && used.guest >= guestBudgetMicroUsd;
  };

  // GET /api/ai/status. `role` chỉ cần khi đã đăng nhập: STAFF / ADMIN không dùng AI (Q1).
  const status = async (principal: AiPrincipal | { kind: "staff" }): Promise<AiStatus> => {
    const now = nowOf();
    if (deps.client === null) return { available: false, reason: "OFF", quota: null };
    if (principal.kind === "staff") return { available: false, reason: "ROLE", quota: null };
    if (await overBudget(audienceOf(principal), now)) {
      return { available: false, reason: "BUDGET", quota: null };
    }
    return {
      available: true,
      reason: null,
      quota: deps.quota.view(principal.key, audienceOf(principal), now),
    };
  };

  // Kiểm cổng rồi GIỮ lượt NGAY (cùng tick với lần kiểm): request song song thấy lượt đã bị giữ.
  const reserveTurn = async (principal: AiPrincipal, audience: Audience, now: Date) => {
    if (await overBudget(audience, now)) throw aiUnavailable("BUDGET");
    if (deps.quota.remaining(principal.key, audience, now) <= 0) {
      const view = deps.quota.view(principal.key, audience, now);
      throw new AppError(
        429,
        "AI_QUOTA_EXCEEDED",
        "Bạn đã dùng hết lượt hỏi Rái Cá AI hôm nay. Bạn vẫn có thể chọn câu hỏi bên dưới",
        { resetAt: view.resetAt },
      );
    }
    deps.quota.consume(principal.key, now);
  };

  // Lỗi upstream: token đã dùng vẫn bị tính tiền nên vẫn ghi chi phí; KHÔNG trừ lượt ngày (đã trả lại
  // ở nơi gọi). Lỗi không phải AiLoopError (lỗi lập trình / DB) ném lại nguyên vẹn.
  const handleLoopFailure = async (
    err: unknown,
    audience: Audience,
    now: Date,
    started: number,
  ): Promise<never> => {
    if (!(err instanceof AiLoopError)) throw err;
    const cost = await recordSafely(now, err.usage, err.rounds, audience);
    logAiTurn({
      audience,
      tools: err.tools,
      rounds: err.rounds,
      stopReason: null,
      usage: err.usage,
      costMicroUsd: cost,
      errorCode: err.code,
      ms: Date.now() - started,
    });
    if (err.code === "AI_AUTH") {
      // Khoá API sai / hết hạn: báo người vận hành. Chỉ tên lớp lỗi, không message của SDK.
      logger.error({ errorName: err.sourceName }, "ai.auth.failed");
      const safe = new Error("AI_AUTH");
      safe.name = err.sourceName;
      reportError(safe);
    }
    throw aiUnavailable("UPSTREAM");
  };

  const ask = async (principal: AiPrincipal, messages: ChatMessage[]): Promise<AskResult> => {
    const started = Date.now();
    const now = nowOf();
    const audience = audienceOf(principal);
    const client = deps.client;
    if (client === null) throw aiUnavailable("OFF");
    await reserveTurn(principal, audience, now);

    try {
      const outcome = await runToolLoop({
        client,
        tools: toolsFor(audience),
        messages: buildMessages(messages, audience, now),
        ctx: {
          actor:
            principal.kind === "customer"
              ? { kind: "customer", userId: principal.userId }
              : { kind: "guest" },
          now,
          proposals: deps.proposals,
          turn: { cardIssued: false },
        },
      });
      const cost = await recordSafely(now, outcome.usage, outcome.rounds, audience);
      logAiTurn({
        audience,
        tools: outcome.runs.map((r) => r.name),
        rounds: outcome.rounds,
        stopReason: outcome.stopReason,
        usage: outcome.usage,
        costMicroUsd: cost,
        ms: Date.now() - started,
      });
      return {
        data: buildReply(outcome),
        meta: { quota: deps.quota.view(principal.key, audience, now) },
      };
    } catch (err) {
      deps.quota.release(principal.key, now);
      return handleLoopFailure(err, audience, now, started);
    }
  };

  // Ghi chi phí; lỗi DB không được làm mất câu trả lời đã có
  const recordSafely = async (
    now: Date,
    usage: Parameters<typeof costMicroUsd>[0],
    rounds: number,
    audience: Audience,
  ): Promise<number> => {
    const cost = costMicroUsd(usage);
    if (rounds === 0 || cost === 0) return cost;
    try {
      await recordUsage(now, usage, rounds, audience === "guest");
    } catch (err) {
      logger.warn({ errorName: err instanceof Error ? err.name : typeof err }, "ai.usage.failed");
    }
    return cost;
  };

  return { status, ask };
};

export type AiService = ReturnType<typeof createAiService>;
