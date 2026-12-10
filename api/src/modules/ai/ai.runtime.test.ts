import { describe, expect, it, vi } from "vitest";
import { resolveModelClient } from "./ai.runtime";
import { AnthropicModelClient } from "./model/anthropic";

// Khoá giả sinh lúc chạy để gitleaks không báo nhầm (không phải secret thật)
const FAKE_KEY = ["khoa", "gia", "lap", String(12345)].join("-");

// TC-072: AI_ENABLED=true mà thiếu khoá → tắt, cảnh báo ĐÚNG MỘT LẦN, chỉ ghi tên biến, không dừng app.
describe("TC-072 resolveModelClient", () => {
  it("AI_ENABLED=false → null, không cảnh báo", () => {
    const warn = vi.fn();
    expect(
      resolveModelClient({ enabled: false, apiKey: "khoa", fakeModel: false }, warn),
    ).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("bật nhưng thiếu khoá hoặc khoá rỗng → null, đúng 1 lần cảnh báo chỉ có tên biến", () => {
    for (const apiKey of [undefined, ""]) {
      const warn = vi.fn();
      expect(resolveModelClient({ enabled: true, apiKey, fakeModel: false }, warn)).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      const message = String(warn.mock.calls[0]?.[0]);
      expect(message).toContain("ANTHROPIC_API_KEY");
    }
  });

  it("bật và có khoá → client Anthropic thật (không gọi mạng khi dựng), không in khoá", () => {
    const warn = vi.fn();
    const client = resolveModelClient({ enabled: true, apiKey: FAKE_KEY, fakeModel: false }, warn);
    expect(client).toBeInstanceOf(AnthropicModelClient);
    expect(warn).not.toHaveBeenCalled();
  });

  it("AI_FAKE_MODEL → mô hình giả cho E2E, không cần khoá", async () => {
    const client = resolveModelClient({ enabled: true, apiKey: undefined, fakeModel: true });
    expect(client).not.toBeNull();
    const res = await client?.create(
      {
        model: "claude-haiku-5-5",
        max_tokens: 100,
        messages: [{ role: "user", content: "xin chào" }],
      },
      { timeoutMs: 1000 },
    );
    expect(res?.stop_reason).toBe("end_turn");
  });
});
