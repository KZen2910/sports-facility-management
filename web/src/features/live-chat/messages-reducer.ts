import type { ChatMessage } from "./types";

// Danh sách tin của một cuộc (design live-chat 4.3): gộp tin theo `id`, thay tin "đang gửi" (optimistic)
// bằng tin thật theo `clientMsgId`, sắp theo `id`. Hàm thuần, không đụng mạng / DOM.
// Luồng: SEND_START → (SEND_OK | RECEIVE của chính mình, cái nào đến trước cũng được) → một bong bóng.

export type PendingMessage = {
  clientMsgId: string;
  text: string;
  createdAt: string;
  /** Gửi lỗi mạng: hiện "Chưa gửi được" + "Thử lại" (gửi lại CÙNG clientMsgId). */
  failed: boolean;
};

export type ThreadState = {
  /** Tin đã lưu ở máy chủ, sắp tăng theo id, không trùng id. */
  messages: ChatMessage[];
  pending: PendingMessage[];
  /** Còn tin cũ hơn tin đầu tiên đang có. */
  hasMore: boolean;
  nextBefore: number | null;
  /** Đã nhận trang đầu từ máy chủ. */
  loaded: boolean;
};

export const initialThread: ThreadState = {
  messages: [],
  pending: [],
  hasMore: false,
  nextBefore: null,
  loaded: false,
};

type Page = { messages: ChatMessage[]; hasMore: boolean; nextBefore: number | null };

export type ThreadAction =
  /** Trang tin MỚI NHẤT (tải lần đầu, hoặc tải lại sau khi nối lại / resync). */
  | ({ type: "LOAD_LATEST" } & Page)
  /** Trang tin cũ hơn (cuộn lên). */
  | ({ type: "LOAD_OLDER" } & Page)
  | { type: "RECEIVE"; message: ChatMessage }
  | { type: "SEND_START"; clientMsgId: string; text: string; createdAt: string }
  | { type: "SEND_OK"; message: ChatMessage }
  | { type: "SEND_FAIL"; clientMsgId: string }
  | { type: "SEND_RETRY"; clientMsgId: string }
  | { type: "SEND_DROP"; clientMsgId: string }
  | { type: "RESET" };

/** Gộp theo id (tin mới ghi đè tin cũ cùng id), sắp tăng dần. */
export function mergeMessages(
  existing: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const message of existing) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** Bỏ tin đang gửi đã có bản thật (cùng clientMsgId). */
function settle(pending: readonly PendingMessage[], messages: readonly ChatMessage[]) {
  const ids = new Set(messages.flatMap((m) => (m.clientMsgId ? [m.clientMsgId] : [])));
  const next = pending.filter((p) => !ids.has(p.clientMsgId));
  return next.length === pending.length ? (pending as PendingMessage[]) : next;
}

export function threadReducer(state: ThreadState, action: ThreadAction): ThreadState {
  switch (action.type) {
    case "LOAD_LATEST": {
      const maxHave = state.messages.length > 0 ? state.messages[state.messages.length - 1].id : 0;
      const minIncoming = action.messages[0]?.id ?? Infinity;
      // Trang mới nhất không nối được với tin đang có (lỡ hơn 30 tin): bỏ tin cũ, giữ trang mới
      const gap = state.messages.length > 0 && action.hasMore && minIncoming > maxHave;
      const messages = gap ? [...action.messages] : mergeMessages(state.messages, action.messages);
      return {
        ...state,
        messages,
        pending: settle(state.pending, messages),
        hasMore: !state.loaded || gap || !action.hasMore ? action.hasMore : state.hasMore,
        nextBefore: !state.loaded || gap || !action.hasMore ? action.nextBefore : state.nextBefore,
        loaded: true,
      };
    }
    case "LOAD_OLDER":
      return {
        ...state,
        messages: mergeMessages(state.messages, action.messages),
        hasMore: action.hasMore,
        nextBefore: action.nextBefore,
      };
    case "RECEIVE": {
      const messages = mergeMessages(state.messages, [action.message]);
      return { ...state, messages, pending: settle(state.pending, [action.message]) };
    }
    case "SEND_START":
      if (state.pending.some((p) => p.clientMsgId === action.clientMsgId)) return state;
      return {
        ...state,
        pending: [
          ...state.pending,
          {
            clientMsgId: action.clientMsgId,
            text: action.text,
            createdAt: action.createdAt,
            failed: false,
          },
        ],
      };
    case "SEND_OK": {
      const messages = mergeMessages(state.messages, [action.message]);
      return { ...state, messages, pending: settle(state.pending, [action.message]) };
    }
    case "SEND_FAIL":
    case "SEND_RETRY": {
      const failed = action.type === "SEND_FAIL";
      return {
        ...state,
        pending: state.pending.map((p) =>
          p.clientMsgId === action.clientMsgId ? { ...p, failed } : p,
        ),
      };
    }
    case "SEND_DROP":
      return {
        ...state,
        pending: state.pending.filter((p) => p.clientMsgId !== action.clientMsgId),
      };
    case "RESET":
      return initialThread;
  }
}

/**
 * Id tin cuối của MÌNH (tin chữ) nếu bên kia đã đọc tới đó, để hiện "Đã xem" dưới đúng tin cuối (AC-03.3).
 * `mine`: tin của phía mình; `otherReadId`: mốc đã đọc của phía bên kia.
 */
export function seenMessageId(
  messages: readonly ChatMessage[],
  mine: (message: ChatMessage) => boolean,
  otherReadId: number,
): number | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.kind !== "TEXT" || !mine(message)) continue;
    return message.id <= otherReadId ? message.id : null;
  }
  return null;
}
