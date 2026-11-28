import { describe, expect, it } from "vitest";
import {
  conversationReducer as reduce,
  initialConversation,
  unansweredQuestion,
  type ChatMessage,
  type ConversationState,
} from "./conversation";

const reply = { kind: "answer", intentId: "contact" } as const;

describe("conversationReducer (chat-widget TC-084, TC-127)", () => {
  it("lịch sử rỗng mở bằng lời chào", () => {
    const state = initialConversation([]);
    expect(state.messages).toEqual([{ id: 0, from: "bot", kind: "greeting", intentId: null }]);
    expect(state.phase).toBe("ready");
    expect(state.silentId).toBe(-1);
  });

  it("có lịch sử: giữ nguyên, nextId nối tiếp, tin bot cũ không đọc lại", () => {
    const history: ChatMessage[] = [
      { id: 3, from: "user", text: "a" },
      { id: 4, from: "bot", kind: "answer", intentId: "contact" },
    ];
    const state = initialConversation(history);
    expect(state.messages).toEqual(history);
    expect(state.nextId).toBe(5);
    expect(state.silentId).toBe(4);
  });

  it("chuỗi ASK → REPLY_START → REPLY_DONE", () => {
    let s = initialConversation([]);
    s = reduce(s, { type: "ASK", text: "huỷ đơn", intentId: "cancel-policy" });
    expect(s.phase).toBe("thinking");
    expect(s.messages.at(-1)).toEqual({
      id: 1,
      from: "user",
      text: "huỷ đơn",
      intentId: "cancel-policy",
    });
    s = reduce(s, { type: "REPLY_START", reply });
    expect(s.phase).toBe("typing");
    expect(s.typingId).toBe(2);
    expect(s.messages.at(-1)).toEqual({ id: 2, from: "bot", kind: "answer", intentId: "contact" });
    s = reduce(s, { type: "REPLY_DONE" });
    expect(s.phase).toBe("ready");
    expect(s.typingId).toBeNull();
  });

  it("ASK giữa lúc typing: tin cũ hiện đủ, câu mới thắng, chỉ một câu trả lời đang chờ", () => {
    let s = initialConversation([]);
    s = reduce(s, { type: "ASK", text: "1" });
    s = reduce(s, { type: "REPLY_START", reply });
    s = reduce(s, { type: "ASK", text: "2" });
    expect(s.typingId).toBeNull();
    expect(s.phase).toBe("thinking");
    s = reduce(s, { type: "REPLY_START", reply });
    expect(s.messages.filter((m) => m.from === "bot" && m.kind === "answer")).toHaveLength(2);
  });

  it("REPLY_START muộn (không còn ở thinking) bị bỏ", () => {
    const s = initialConversation([]);
    expect(reduce(s, { type: "REPLY_START", reply })).toBe(s);
  });

  it("REVEAL_ALL hiện đủ tin đang chạy; ngoài typing thì không đổi", () => {
    let s = reduce(initialConversation([]), { type: "ASK", text: "x" });
    s = reduce(s, { type: "REPLY_START", reply });
    s = reduce(s, { type: "REVEAL_ALL" });
    expect(s.phase).toBe("ready");
    expect(reduce(s, { type: "REVEAL_ALL" })).toBe(s);
  });

  it("RESUME: chỉ khi tin cuối là của người dùng (trả lời bù)", () => {
    const pending = initialConversation([{ id: 0, from: "user", text: "huỷ đơn" }]);
    expect(unansweredQuestion(pending.messages)?.text).toBe("huỷ đơn");
    expect(reduce(pending, { type: "RESUME" }).phase).toBe("thinking");
    const answered = initialConversation([
      { id: 0, from: "user", text: "a" },
      { id: 1, from: "bot", kind: "fallback", intentId: null },
    ]);
    expect(unansweredQuestion(answered.messages)).toBeNull();
    expect(reduce(answered, { type: "RESUME" })).toBe(answered);
  });

  it("RESET về lời chào, tăng epoch", () => {
    let s: ConversationState = initialConversation([]);
    s = reduce(s, { type: "ASK", text: "x" });
    s = reduce(s, { type: "RESET" });
    expect(s.messages).toHaveLength(1);
    expect(s.messages[0].from === "bot" && s.messages[0].kind).toBe("greeting");
    expect(s.epoch).toBe(1);
    expect(s.phase).toBe("ready");
  });
});
