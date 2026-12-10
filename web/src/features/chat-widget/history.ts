import { parseCard } from "./answers/ai-client";
import type { AiAction, AiLink, AiMessage, CardView } from "./answers/ai-types";
import { settleExpiry } from "./answers/card-state";
import { isBotReplyKind, isIntentId } from "./answers/types";
import { defaultStorage, type HistoryStorage } from "./clear-history";
import { parseAiLink } from "./links";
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

export { historyOwner, type HistoryOwner } from "./clear-history";
import type { HistoryOwner } from "./clear-history";

// Kiểm tra bằng tay thay cho Zod: Zod thêm ~30 KB gzip vào tầng 1 (ngân sách 25 KB), mà dạng dữ
// liệu ở đây chỉ có hai loại tin. Trường thừa bị bỏ vì ta dựng lại object mới từ các trường đã kiểm.

// Tin AI chỉ lưu chữ ≤ 800 ký tự (như máy chủ trả), tối đa 2 liên kết có kiểu và 1 thẻ.
const MAX_AI_TEXT = 800;
const MAX_LINKS = 2;
const STORED_ONLY_STATUS = ["DISMISSED", "CLOSED"];

function toCard(value: unknown, nowMs: number): CardView | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const local = typeof v.status === "string" && STORED_ONLY_STATUS.includes(v.status);
  const base = parseCard(local ? { ...v, status: "PENDING" } : v);
  if (!base) return null;
  const card: CardView = { ...base };
  if (local) card.status = v.status as "DISMISSED" | "CLOSED";
  if (typeof v.closedCode === "string" && /^[A-Z_]{1,60}$/.test(v.closedCode)) {
    card.closedCode = v.closedCode;
  }
  // Thẻ PENDING đã quá hạn không bao giờ thành nút bấm được (TC-113)
  return settleExpiry(card, nowMs);
}

function toAiMessage(value: unknown, nowMs: number): AiMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.text !== "string" || v.text.trim() === "" || v.text.length > MAX_AI_TEXT) {
    return null;
  }
  if (!Array.isArray(v.links)) return null;
  const links: AiLink[] = [];
  for (const raw of v.links) {
    const link = parseAiLink(raw);
    if (link) links.push(link);
    if (links.length === MAX_LINKS) break;
  }
  const action: AiAction | null = v.action === "handoff" || v.action === "login" ? v.action : null;
  const card = v.card === null || v.card === undefined ? null : toCard(v.card, nowMs);
  // Có thẻ nhưng hỏng → bỏ cả tin (không hiện câu nói "bấm Xác nhận" mà không có thẻ)
  if (v.card !== null && v.card !== undefined && !card) return null;
  return {
    text: v.text,
    links,
    action,
    card,
    ...(v.notice === true ? { notice: true as const } : {}),
  };
}

function toMessage(value: unknown, nowMs: number, version: number): ChatMessage | null {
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
    if (!isBotReplyKind(v.kind)) return null;
    if (v.intentId !== null && !isIntentId(v.intentId)) return null;
    if (v.kind === "ai") {
      if (version < 2) return null;
      const ai = toAiMessage(v.ai, nowMs);
      return ai ? { id: v.id, from: "bot", kind: "ai", intentId: null, ai } : null;
    }
    return { id: v.id, from: "bot", kind: v.kind, intentId: v.intentId };
  }
  return null;
}

function parseContainer(
  raw: string,
): { owner: string; version: number; messages: unknown[] } | null {
  const data: unknown = JSON.parse(raw);
  if (typeof data !== "object" || data === null) return null;
  const v = data as Record<string, unknown>;
  // Đọc được bản 1 (chưa có tin AI) và bản hiện tại; bản lạ → bỏ
  if ((v.v !== 1 && v.v !== HISTORY_VERSION) || typeof v.owner !== "string") return null;
  if (!Array.isArray(v.messages)) return null;
  return { owner: v.owner, version: v.v, messages: v.messages };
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
    const nowMs = Date.now();
    const messages: ChatMessage[] = [];
    for (const item of parsed.messages) {
      const m = toMessage(item, nowMs, parsed.version);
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
