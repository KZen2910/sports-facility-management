import { resolveAiLinks } from "../links";
import { AI_QUOTA_TEXT, AI_REFUSAL_TEXT, askFailure, type AskFailure } from "./ai-messages";
import { askAi } from "./ai-client";
import type { AiAction, AiMessage, AiQuota } from "./ai-types";
import { toCardView } from "./card-state";
import type { AnswerContext, AnswerSource, BotReply, Question } from "./types";

// Nguồn trả lời bằng AI (ADR-0016 chừa sẵn chỗ này, ADR-0023). Chỉ nhận câu hỏi gõ tay: bấm menu luôn
// đi nguồn soạn sẵn (với-fallback.ts). Lỗi được ném dưới dạng AiSourceError để withFallback đổi thành
// câu thông báo + menu; huỷ (đóng khung, câu mới) thì để AbortError đi thẳng.

export const MAX_AI_TEXT = 800;

/** Lỗi đã được dịch sang tiếng Việt: `notice` null = để nguồn soạn sẵn trả lời thay. */
export class AiSourceError extends Error {
  constructor(
    readonly notice: { text: string; action: AiAction | null } | null,
    readonly resetAt?: string,
  ) {
    super("AI_SOURCE_ERROR");
    this.name = "AiSourceError";
  }
}

/** Nội dung bot kiểu "ai" từ một phần AiMessage (dùng cho cả câu mới và tin đọc lại từ lịch sử). */
export function describeAi(ai: AiMessage): BotReply {
  return {
    kind: "ai",
    intentId: null,
    text: ai.text,
    links: resolveAiLinks(ai.links),
    ...(ai.action ? { action: ai.action } : {}),
    ai,
  };
}

/** Câu thông báo của AI (hết lượt, tạm nghỉ, quá nhanh…): linh vật xin lỗi, không gửi lại cho mô hình. */
export function noticeReply(text: string, action: AiAction | null = null): BotReply {
  return describeAi({ text, links: [], action, card: null, notice: true });
}

export type AiSourceDeps = {
  ask?: typeof askAi;
  /** Số lượt còn lại mới nhất (từ meta của /ask hoặc 429). */
  onQuota?: (quota: AiQuota) => void;
  /** Hết lượt đã biết và chưa tới giờ mở lại → khỏi gọi mạng. */
  getQuota?: () => AiQuota | null;
  /** 401 SESSION_EXPIRED: để chỗ gọi làm mới trạng thái đăng nhập. */
  onSessionExpired?: () => void;
  now?: () => number;
};

export function createAiSource(
  scripted: Pick<AnswerSource, "menu" | "greet">,
  deps: AiSourceDeps = {},
): AnswerSource {
  const ask = deps.ask ?? askAi;
  const now = deps.now ?? Date.now;
  return {
    id: "ai",
    menu: (ctx) => scripted.menu(ctx),
    greet: (ctx) => scripted.greet(ctx),
    async reply(question: Question, ctx: AnswerContext, signal: AbortSignal): Promise<BotReply> {
      if (question.type !== "text") throw new Error("Nguồn AI chỉ nhận câu hỏi gõ tay");
      const known = deps.getQuota?.();
      if (known && known.remaining <= 0 && now() < Date.parse(known.resetAt)) {
        throw new AiSourceError({ text: AI_QUOTA_TEXT, action: null });
      }
      const recent = ctx.recent ?? [{ role: "user" as const, text: question.text }];
      let answer;
      try {
        answer = await ask(recent, signal);
      } catch (error) {
        if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
          throw error;
        }
        const outcome = askFailure(error);
        if (outcome.kind === "notice") {
          if (outcome.resetAt) deps.onQuota?.({ limit: 0, remaining: 0, resetAt: outcome.resetAt });
          if (outcome.action === "login") deps.onSessionExpired?.();
        }
        throw failure(outcome);
      }
      if (answer.quota) deps.onQuota?.(answer.quota);
      const refused = answer.kind === "refusal" || answer.text.trim() === "";
      return describeAi({
        text: refused ? AI_REFUSAL_TEXT : answer.text.slice(0, MAX_AI_TEXT),
        links: refused ? [] : answer.links,
        action: refused ? null : answer.action,
        card: refused || !answer.card ? null : toCardView(answer.card),
      });
    },
  };
}

function failure(outcome: AskFailure): AiSourceError {
  return outcome.kind === "scripted"
    ? new AiSourceError(null)
    : new AiSourceError({ text: outcome.text, action: outcome.action }, outcome.resetAt);
}
