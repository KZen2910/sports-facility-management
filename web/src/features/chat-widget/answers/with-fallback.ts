import { AiSourceError, noticeReply } from "./ai-source";
import { AI_UNAVAILABLE_TEXT } from "./ai-messages";
import type { AnswerContext, AnswerSource, BotReply, Question } from "./types";

/**
 * Ghép nguồn AI với nguồn soạn sẵn (ADR-0016, design ai-assistant 5):
 *  - bấm menu → luôn nguồn soạn sẵn (không gọi AI, không trừ lượt);
 *  - gõ chữ → AI khi `isAvailable()` (trạng thái từ /api/ai/status), ngược lại nguồn soạn sẵn như cũ;
 *  - AI lỗi → câu thông báo tiếng Việt (menu soạn sẵn luôn hiện dưới tin bot); riêng lỗi 400 thì để nguồn
 *    soạn sẵn trả lời ("chưa hiểu"). Huỷ (AbortError) đi thẳng, không biến thành thông báo.
 */
export function withFallback(
  ai: AnswerSource,
  scripted: AnswerSource,
  isAvailable: () => boolean | Promise<boolean>,
): AnswerSource {
  return {
    id: "ai",
    menu: (ctx) => scripted.menu(ctx),
    greet: (ctx) => scripted.greet(ctx),
    async reply(question: Question, ctx: AnswerContext, signal: AbortSignal): Promise<BotReply> {
      if (question.type === "menu" || !(await isAvailable())) {
        return scripted.reply(question, ctx, signal);
      }
      try {
        return await ai.reply(question, ctx, signal);
      } catch (error) {
        if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
          throw error;
        }
        if (error instanceof AiSourceError) {
          if (error.notice === null) return scripted.reply(question, ctx, signal);
          return noticeReply(error.notice.text, error.notice.action);
        }
        return noticeReply(AI_UNAVAILABLE_TEXT);
      }
    },
  };
}
