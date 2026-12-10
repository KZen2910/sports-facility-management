import type { ChatMessage } from "../conversation";
import { MAX_INPUT_LENGTH } from "../config";
import type { RecentMessage } from "./ai-types";
import { describeMessage } from "./describe";
import type { AnswerContext } from "./types";

// Ngữ cảnh gửi /api/ai/ask (design ai-assistant 2.3, BR-06): tối đa 10 tin gần nhất, tin bot soạn sẵn
// gửi dưới dạng chữ đầy đủ của nó, MỖI tin assistant cắt ≤ 1000 ký tự (quá thì máy chủ trả 400). Tin
// thông báo lỗi của AI không gửi lại. Không gửi liên kết, thẻ hay bất cứ thứ gì ngoài chữ.

export const MAX_RECENT_MESSAGES = 10;
export const MAX_ASSISTANT_TEXT = 1000;

export function recentOf(messages: readonly ChatMessage[], ctx: AnswerContext): RecentMessage[] {
  const out: RecentMessage[] = [];
  for (const message of messages) {
    if (message.from === "user") {
      const text = message.text.trim().slice(0, MAX_INPUT_LENGTH);
      if (text !== "") out.push({ role: "user", text });
      continue;
    }
    if (message.ai?.notice) continue;
    const text = describeMessage(message, ctx).text.slice(0, MAX_ASSISTANT_TEXT);
    if (text.trim() !== "") out.push({ role: "assistant", text });
  }
  return out.slice(-MAX_RECENT_MESSAGES);
}
