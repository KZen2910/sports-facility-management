import { z } from "zod";
import { INTENT_IDS } from "./answers/types";
import { defaultStorage, type HistoryStorage } from "./clear-history";
import type { ChatMessage } from "./conversation";
import {
  HISTORY_STORAGE_KEY,
  HISTORY_VERSION,
  MAX_HISTORY_MESSAGES,
  MAX_INPUT_LENGTH,
} from "./config";

// Lịch sử chat trong sessionStorage (BR-09): không gửi lên máy chủ, mất khi đóng tab. Mọi truy cập
// bọc try/catch: storage lỗi / bị chặn thì widget vẫn chạy, chỉ không nhớ. Đọc bằng Zod: dữ liệu sai
// dạng bị bỏ, trường thừa bị bỏ (không chèn được chữ / liên kết lạ bằng cách sửa tay storage).

export { clearChatHistory } from "./clear-history";

/** Chủ của bản lưu: khách chưa đăng nhập hoặc một tài khoản. Đổi chủ thì lịch sử bị xoá. */
export type HistoryOwner = "guest" | `u:${number}`;
export const historyOwner = (userId: number | null | undefined): HistoryOwner =>
  typeof userId === "number" ? `u:${userId}` : "guest";

const intentId = z.enum(INTENT_IDS);
const userMessage = z.object({
  id: z.number().int().nonnegative(),
  from: z.literal("user"),
  text: z.string().max(MAX_INPUT_LENGTH),
  intentId: intentId.optional().catch(undefined),
});
const botMessage = z.object({
  id: z.number().int().nonnegative(),
  from: z.literal("bot"),
  kind: z.enum(["greeting", "answer", "fallback", "soon"]),
  intentId: intentId.nullable(),
});
const message = z.union([userMessage, botMessage]);

const container = z.object({
  v: z.literal(HISTORY_VERSION),
  owner: z.string(),
  messages: z.array(z.unknown()),
});

function toMessage(value: unknown): ChatMessage | null {
  const parsed = message.safeParse(value);
  if (!parsed.success) return null;
  const data = parsed.data;
  if (data.from === "bot") return data;
  return data.intentId
    ? { id: data.id, from: "user", text: data.text, intentId: data.intentId }
    : { id: data.id, from: "user", text: data.text };
}

/** Đọc lịch sử của `owner`; mọi lỗi, sai dạng, khác chủ đều cho kết quả rỗng (khác chủ thì xoá luôn). */
export function loadHistory(
  owner: HistoryOwner,
  storage: HistoryStorage | null = defaultStorage(),
): ChatMessage[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY);
    if (raw === null) return [];
    const parsed = container.safeParse(JSON.parse(raw));
    if (!parsed.success) return [];
    if (parsed.data.owner !== owner) {
      storage.removeItem(HISTORY_STORAGE_KEY);
      return [];
    }
    const seen = new Set<number>();
    const messages: ChatMessage[] = [];
    for (const item of parsed.data.messages) {
      const m = toMessage(item);
      if (!m || seen.has(m.id)) continue;
      seen.add(m.id);
      messages.push(m);
    }
    return messages.slice(-MAX_HISTORY_MESSAGES);
  } catch {
    return [];
  }
}

/** Ghi tối đa 50 tin mới nhất; rỗng thì xoá khoá. */
export function saveHistory(
  owner: HistoryOwner,
  messages: readonly ChatMessage[],
  storage: HistoryStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    if (messages.length === 0) {
      storage.removeItem(HISTORY_STORAGE_KEY);
      return;
    }
    const value = {
      v: HISTORY_VERSION,
      owner,
      messages: messages.slice(-MAX_HISTORY_MESSAGES),
    };
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Không nhớ được lịch sử, widget vẫn chạy
  }
}
