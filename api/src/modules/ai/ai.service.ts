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
import { costMicroUsd, recordUsage, todayCostMicroUsd } from "./ai.usage";
import type { ModelClient } from "./model/model-client";
import { toolsFor } from "./tools/registry";

// Cổng và điều phối một lượt hỏi (design ai-assistant 2.9): AI bật? → ngân sách ngày → lượt ngày →
// vòng lặp tool → ghi chi phí → trừ lượt (chỉ khi thành công) → dựng câu trả lời.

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

  const overBudget = async (now: Date): Promise<boolean> =>
    (await todayCostMicroUsd(now)) >= deps.budgetMicroUsd;

  // GET /api/ai/status. `role` chỉ cần khi đã đăng nhập: STAFF / ADMIN không dùng AI (Q1).
  const status = async (principal: AiPrincipal | { kind: "staff" }): Promise<AiStatus> => {
    const now = nowOf();
    if (deps.client === null) return { available: false, reason: "OFF", quota: null };
    if (principal.kind === "staff") return { available: false, reason: "ROLE", quota: null };
    if (await overBudget(now)) return { available: false, reason: "BUDGET", quota: null };
    return {
      available: true,
      reason: null,
      quota: deps.quota.view(principal.key, audienceOf(principal), now),
    };
  };

  const ask = async (principal: AiPrincipal, messages: ChatMessage[]): Promise<AskResult> => {
    const started = Date.now();
    const now = nowOf();
    const audience = audienceOf(principal);
    const client = deps.client;
    if (client === null) throw aiUnavailable("OFF");
    if (await overBudget(now)) throw aiUnavailable("BUDGET");
    if (deps.quota.remaining(principal.key, audience, now) <= 0) {
      const view = deps.quota.view(principal.key, audience, now);
      throw new AppError(
        429,
        "AI_QUOTA_EXCEEDED",
        "Bạn đã dùng hết lượt hỏi Rái Cá AI hôm nay. Bạn vẫn có thể chọn câu hỏi bên dưới",
        { resetAt: view.resetAt },
      );
    }
    // Giữ lượt NGAY (cùng tick với lần kiểm ở trên): request song song thấy lượt đã bị giữ.
    // Lỗi ở bất kỳ đâu phía dưới thì trả lại (BR-09: lỗi không trừ lượt ngày).
    deps.quota.consume(principal.key, now);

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
      const cost = await recordSafely(now, outcome.usage, outcome.rounds);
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
      if (!(err instanceof AiLoopError)) throw err;
      // Lỗi upstream: token đã dùng vẫn bị tính tiền nên vẫn ghi chi phí; KHÔNG trừ lượt ngày
      const cost = await recordSafely(now, err.usage, err.rounds);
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
    }
  };

  // Ghi chi phí; lỗi DB không được làm mất câu trả lời đã có
  const recordSafely = async (
    now: Date,
    usage: Parameters<typeof costMicroUsd>[0],
    rounds: number,
  ): Promise<number> => {
    const cost = costMicroUsd(usage);
    if (rounds === 0 || cost === 0) return cost;
    try {
      await recordUsage(now, usage, rounds);
    } catch (err) {
      logger.warn({ errorName: err instanceof Error ? err.name : typeof err }, "ai.usage.failed");
    }
    return cost;
  };

  return { status, ask };
};

export type AiService = ReturnType<typeof createAiService>;
