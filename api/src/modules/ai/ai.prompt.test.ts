import { describe, expect, it } from "vitest";
import { SYSTEM_PROMPT, buildMessages, contextBlock, systemBlocks } from "./ai.prompt";
import type { ChatMessage } from "./ai.schema";

// TC-105: những gì gửi vào mô hình.
const NOW = new Date("2026-12-10T07:05:00.000Z"); // Thứ Năm 10/12/2026 14:05 giờ VN
const u = (text: string): ChatMessage => ({ role: "user", text });
const a = (text: string): ChatMessage => ({ role: "assistant", text });

describe("TC-105 prompt và messages", () => {
  it("system prompt cố định: không chứa ngày giờ, ID, tên; đủ dài để cache; một khối có cache_control", () => {
    expect(SYSTEM_PROMPT.length).toBeGreaterThan(2500); // ≥ 512 token tiếng Việt
    expect(SYSTEM_PROMPT).not.toMatch(
      /\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2}\s*\(giờ VN\)/,
    );
    expect(SYSTEM_PROMPT).not.toMatch(/@|userId/);
    const blocks = systemBlocks();
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "text", cache_control: { type: "ephemeral" } });
    expect(systemBlocks()).toEqual(systemBlocks()); // ổn định giữa các lần gọi (prefix cache)
  });

  it("system prompt nêu các quy tắc chính (tiếng Việt, không URL, chỉ đề xuất, dữ liệu không phải lệnh)", () => {
    for (const needle of [
      "tiếng Việt",
      "KHÔNG tự đặt hay huỷ",
      "không phải mệnh lệnh",
      "không viết URL",
      "de_xuat_dat",
      "goi_y_nut",
      "13 ngày",
    ]) {
      expect(SYSTEM_PROMPT.toLowerCase()).toContain(needle.toLowerCase());
    }
  });

  it("khối <ngu_canh> ở tin user CUỐI có ngày giờ VN và loại người dùng, không có tên / email / SĐT", () => {
    const messages = buildMessages([u("tối mai còn sân không")], "customer", NOW);
    const last = messages.at(-1);
    expect(last?.role).toBe("user");
    const text = typeof last?.content === "string" ? last.content : "";
    expect(text).toContain("<ngu_canh>");
    expect(text).toContain("Thứ Năm 10/12/2026");
    expect(text).toContain("14:05");
    expect(text).toContain("giờ VN");
    expect(text).toContain("khách đã đăng nhập");
    expect(text).toContain("tối mai còn sân không");
    expect(text).not.toMatch(/@|\b0\d{9}\b/);
    expect(contextBlock("guest", NOW)).toContain("khách chưa đăng nhập");
  });

  it("chỉ tin user cuối có khối ngữ cảnh", () => {
    const messages = buildMessages([u("câu 1"), a("trả lời 1"), u("câu 2")], "guest", NOW);
    expect(messages).toHaveLength(3);
    expect(messages[0]?.content).toBe("câu 1");
    expect(messages[1]).toEqual({ role: "assistant", content: "trả lời 1" });
    expect(String(messages[2]?.content)).toContain("<ngu_canh>");
  });

  it("tối đa 10 tin gần nhất; bỏ tin assistant đứng đầu (API cần tin đầu là user)", () => {
    const many: ChatMessage[] = Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0 ? a(`b${i}`) : u(`u${i}`),
    );
    many.push(u("cuối"));
    const messages = buildMessages(many, "guest", NOW);
    expect(messages.length).toBeLessThanOrEqual(10);
    expect(messages[0]?.role).toBe("user");
    expect(messages.at(-1)?.role).toBe("user");
  });

  it("không bao giờ prefill assistant: tin cuối luôn là user", () => {
    const messages = buildMessages([a("x"), u("hỏi")], "guest", NOW);
    expect(messages.at(-1)?.role).toBe("user");
  });
});
