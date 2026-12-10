import type { ChatMessage } from "../conversation";
import { describeAi } from "./ai-source";
import { describeBot } from "./scripted-source";
import type { AnswerContext, BotReply } from "./types";

/**
 * Nội dung của một tin bot để hiển thị: tin AI dựng từ phần `ai` đã lưu (liên kết kiểm lại), các tin
 * còn lại dựng lại từ script.ts theo loại + intentId (BR-09, BR-10).
 */
export function describeMessage(
  message: Extract<ChatMessage, { from: "bot" }>,
  ctx: AnswerContext,
): BotReply {
  if (message.kind === "ai" && message.ai) return describeAi(message.ai);
  return describeBot(message.kind === "ai" ? "fallback" : message.kind, message.intentId, ctx);
}
