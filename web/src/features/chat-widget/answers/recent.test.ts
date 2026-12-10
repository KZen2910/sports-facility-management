import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../conversation";
import { MAX_ASSISTANT_TEXT, MAX_RECENT_MESSAGES, recentOf } from "./recent";
import type { AnswerContext } from "./types";

const ctx: AnswerContext = { audience: "guest", userName: null };
const user = (id: number, text = `câu ${id}`): ChatMessage => ({ id, from: "user", text });
const ai = (id: number, text: string, notice = false): ChatMessage => ({
  id,
  from: "bot",
  kind: "ai",
  intentId: null,
  ai: { text, links: [], action: null, card: null, ...(notice ? { notice: true as const } : {}) },
});

describe("recentOf (TC-131, design 2.3)", () => {
  it("đúng 10 tin gần nhất, tin cuối là câu đang hỏi", () => {
    const messages: ChatMessage[] = [];
    for (let i = 0; i < 12; i += 1) messages.push(user(i * 2), ai(i * 2 + 1, `đáp ${i}`));
    messages.push(user(99, "câu cuối"));
    const recent = recentOf(messages, ctx);
    expect(recent).toHaveLength(MAX_RECENT_MESSAGES);
    expect(recent[recent.length - 1]).toEqual({ role: "user", text: "câu cuối" });
  });

  it("mỗi tin assistant cắt ≤ 1000 ký tự (tránh 400 phía máy chủ)", () => {
    const long = "ă".repeat(1500);
    const recent = recentOf([user(0), ai(1, long), user(2)], ctx);
    expect(recent[1].role).toBe("assistant");
    expect(recent[1].text).toHaveLength(MAX_ASSISTANT_TEXT);
  });

  it("tin soạn sẵn gửi dưới dạng chữ đầy đủ của nó (kể cả câu dài hơn 1000 thì bị cắt)", () => {
    const recent = recentOf(
      [{ id: 0, from: "bot", kind: "answer", intentId: "cancel-policy" }, user(1)],
      ctx,
    );
    expect(recent[0].role).toBe("assistant");
    expect(recent[0].text.length).toBeGreaterThan(20);
    expect(recent[0].text.length).toBeLessThanOrEqual(MAX_ASSISTANT_TEXT);
  });

  it("không gửi lại thông báo lỗi của AI; tin user cắt ≤ 200", () => {
    const recent = recentOf(
      [user(0), ai(1, "Trợ lý AI đang tạm nghỉ", true), user(2, "x".repeat(300))],
      ctx,
    );
    expect(recent.map((m) => m.role)).toEqual(["user", "user"]);
    expect(recent[1].text).toHaveLength(200);
  });

  it("chỉ gửi chữ: không có liên kết, thẻ hay trường nào khác", () => {
    const recent = recentOf([user(0), ai(1, "có thẻ")], ctx);
    for (const m of recent) expect(Object.keys(m).sort()).toEqual(["role", "text"]);
  });
});
