import type { AiMessage, CardView } from "./answers/ai-types";
import type { BotReply, BotReplyKind, IntentId } from "./answers/types";

// Hội thoại: reducer thuần, không hẹn giờ, không đụng DOM (hẹn giờ ở use-chat.ts).
// Tin bot chỉ lưu loại + intentId; chữ và liên kết dựng lại từ script.ts lúc hiển thị (BR-09, BR-10).
// Riêng tin của trợ lý AI (kind "ai") lưu thêm `ai`: chữ, liên kết có kiểu, thẻ xác nhận (ai-assistant BR-11).

export type ChatMessage =
  | { id: number; from: "user"; text: string; intentId?: IntentId }
  | { id: number; from: "bot"; kind: BotReplyKind; intentId: IntentId | null; ai?: AiMessage };

export type Phase = "ready" | "thinking" | "typing";

export type ConversationState = {
  messages: ChatMessage[];
  phase: Phase;
  /** Tin bot đang chạy chữ (null = mọi tin đã hiện đủ). */
  typingId: number | null;
  nextId: number;
  /** Tăng mỗi lần "Bắt đầu lại": làm khoá cho vùng đọc màn hình. */
  epoch: number;
  /** Tin bot có id nhỏ hơn hoặc bằng giá trị này đến từ lịch sử cũ: không đọc lên lại. */
  silentId: number;
};

export type ConversationAction =
  | { type: "ASK"; text: string; intentId?: IntentId }
  /** Trả lời bù cho câu hỏi cuối chưa có trả lời (mở lại khung, Q6). */
  | { type: "RESUME" }
  | { type: "REPLY_START"; reply: Pick<BotReply, "kind" | "intentId" | "ai"> }
  /** Thẻ xác nhận đổi trạng thái (đã đặt, hết hạn, bỏ qua, giá mới…). */
  | { type: "CARD_UPDATE"; messageId: number; card: CardView }
  | { type: "REPLY_DONE" }
  | { type: "REVEAL_ALL" }
  | { type: "RESET" };

const maxId = (messages: readonly ChatMessage[]) =>
  messages.reduce((max, m) => Math.max(max, m.id), -1);

/** Trạng thái đầu: có lịch sử thì dùng, chưa có thì mở bằng lời chào. */
export function initialConversation(history: readonly ChatMessage[]): ConversationState {
  if (history.length === 0) {
    return {
      messages: [{ id: 0, from: "bot", kind: "greeting", intentId: null }],
      phase: "ready",
      typingId: null,
      nextId: 1,
      epoch: 0,
      silentId: -1,
    };
  }
  const lastBot = [...history].reverse().find((m) => m.from === "bot");
  return {
    messages: [...history],
    phase: "ready",
    typingId: null,
    nextId: maxId(history) + 1,
    epoch: 0,
    silentId: lastBot ? lastBot.id : -1,
  };
}

/** Câu hỏi cuối chưa có trả lời (tin cuối là của người dùng), hoặc null. */
export function unansweredQuestion(
  messages: readonly ChatMessage[],
): Extract<ChatMessage, { from: "user" }> | null {
  const last = messages[messages.length - 1];
  return last && last.from === "user" ? last : null;
}

export function conversationReducer(
  state: ConversationState,
  action: ConversationAction,
): ConversationState {
  switch (action.type) {
    case "ASK": {
      const message: ChatMessage = {
        id: state.nextId,
        from: "user",
        text: action.text,
        ...(action.intentId ? { intentId: action.intentId } : {}),
      };
      // Hỏi giữa lúc bot đang gõ: tin cũ hiện đủ ngay (typingId = null), câu mới thắng
      return {
        ...state,
        messages: [...state.messages, message],
        nextId: state.nextId + 1,
        phase: "thinking",
        typingId: null,
      };
    }
    case "RESUME":
      return unansweredQuestion(state.messages)
        ? { ...state, phase: "thinking", typingId: null }
        : state;
    case "REPLY_START": {
      if (state.phase !== "thinking") return state; // câu trả lời cũ đến muộn
      const message: ChatMessage = {
        id: state.nextId,
        from: "bot",
        kind: action.reply.kind,
        intentId: action.reply.intentId,
        ...(action.reply.ai ? { ai: action.reply.ai } : {}),
      };
      return {
        ...state,
        messages: [...state.messages, message],
        nextId: state.nextId + 1,
        phase: "typing",
        typingId: message.id,
      };
    }
    case "REPLY_DONE":
    case "REVEAL_ALL":
      return state.phase === "typing" ? { ...state, phase: "ready", typingId: null } : state;
    case "CARD_UPDATE":
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.id === action.messageId && m.from === "bot" && m.ai
            ? { ...m, ai: { ...m.ai, card: action.card } }
            : m,
        ),
      };
    case "RESET":
      return { ...initialConversation([]), epoch: state.epoch + 1 };
  }
}
