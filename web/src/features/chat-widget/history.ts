import { isIntentId, type BotReplyKind } from "./answers/types";
import { defaultStorage, type HistoryStorage } from "./clear-history";
import type { ChatMessage } from "./conversation";
import {
  HISTORY_STORAGE_KEY,
  HISTORY_VERSION,
  MAX_HISTORY_MESSAGES,
  MAX_INPUT_LENGTH,
} from "./config";

// Lịch sử chat trong sessionStorage (BR-09): không gửi lên máy chủ, mất khi đóng tab. Mọi truy cập
// bọc try/catch: storage lỗi / bị chặn thì widget vẫn chạy, chỉ không nhớ. Đọc có kiểm tra: dữ liệu sai
// dạng bị bỏ, trường thừa bị bỏ (không chèn được chữ / liên kết lạ bằng cách sửa tay storage).

export { clearChatHistory } from "./clear-history";

/** Chủ của bản lưu: khách chưa đăng nhập hoặc một tài khoản. Đổi chủ thì lịch sử bị xoá. */
export type HistoryOwner = "guest" | `u:${number}`;
export const historyOwner = (userId: number | null | undefined): HistoryOwner =>
  typeof userId === "number" ? `u:${userId}` : "guest";

// Kiểm tra bằng tay thay cho Zod: Zod thêm ~30 KB gzip vào tầng 1 (ngân sách 25 KB), mà dạng dữ
// liệu ở đây chỉ có hai loại tin. Trường thừa bị bỏ vì ta dựng lại object mới từ các trường đã kiểm.
const KINDS: readonly string[] = ["greeting", "answer", "fallback", "soon"];

function toMessage(value: unknown): ChatMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "number" || !Number.isInteger(v.id) || v.id < 0) return null;
  if (v.from === "user") {
    if (typeof v.text !== "string" || v.text.length > MAX_INPUT_LENGTH) return null;
    return isIntentId(v.intentId)
      ? { id: v.id, from: "user", text: v.text, intentId: v.intentId }
      : { id: v.id, from: "user", text: v.text };
  }
  if (v.from === "bot") {
    if (typeof v.kind !== "string" || !KINDS.includes(v.kind)) return null;
    if (v.intentId !== null && !isIntentId(v.intentId)) return null;
    return { id: v.id, from: "bot", kind: v.kind as BotReplyKind, intentId: v.intentId };
  }
  return null;
}

function parseContainer(raw: string): { owner: string; messages: unknown[] } | null {
  const data: unknown = JSON.parse(raw);
  if (typeof data !== "object" || data === null) return null;
  const v = data as Record<string, unknown>;
  if (v.v !== HISTORY_VERSION || typeof v.owner !== "string" || !Array.isArray(v.messages)) {
    return null;
  }
  return { owner: v.owner, messages: v.messages };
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
    const parsed = parseContainer(raw);
    if (!parsed) return [];
    if (parsed.owner !== owner) {
      storage.removeItem(HISTORY_STORAGE_KEY);
      return [];
    }
    const seen = new Set<number>();
    const messages: ChatMessage[] = [];
    for (const item of parsed.messages) {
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
