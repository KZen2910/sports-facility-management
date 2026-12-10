import { describe, expect, it, vi } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { apiCard } from "../chat-test-utils";
import { AI_TIMEOUT } from "./ai-client";
import { AI_QUOTA_TEXT, AI_RATE_TEXT, AI_REFUSAL_TEXT, AI_UNAVAILABLE_TEXT } from "./ai-messages";
import { createAiSource, noticeReply } from "./ai-source";
import type { AiAnswer } from "./ai-types";
import { parseCard } from "./ai-client";
import { scriptedSource } from "./scripted-source";
import type { AnswerContext } from "./types";
import { withFallback } from "./with-fallback";

const quota = { limit: 30, remaining: 20, resetAt: "2026-12-10T17:00:00.000Z" };
const answer = (patch: Partial<AiAnswer> = {}): AiAnswer => ({
  kind: "ai",
  text: "Còn 3 sân pickleball trống tối mai",
  links: [{ type: "venue", slug: "san-abc", label: "Xem sân Sân ABC" }],
  action: null,
  card: null,
  quota,
  ...patch,
});
const ctx: AnswerContext = {
  audience: "guest",
  userName: null,
  recent: [{ role: "user", text: "tối mai còn sân không" }],
};
const signal = new AbortController().signal;
const ask = { type: "text" as const, text: "tối mai còn sân không" };

const make = (askFn: () => Promise<AiAnswer>, extra: Parameters<typeof createAiSource>[1] = {}) =>
  createAiSource(scriptedSource, { ask: askFn, ...extra });

describe("createAiSource", () => {
  it("trả tin kind ai kèm chữ, liên kết đã ghép href, báo số lượt còn lại", async () => {
    const onQuota = vi.fn();
    const askFn = vi.fn().mockResolvedValue(answer());
    const reply = await make(askFn, { onQuota }).reply(ask, ctx, signal);
    expect(askFn).toHaveBeenCalledWith(ctx.recent, signal);
    expect(reply.kind).toBe("ai");
    expect(reply.text).toBe("Còn 3 sân pickleball trống tối mai");
    expect(reply.links).toEqual([{ label: "Xem sân Sân ABC", href: "/venues/san-abc" }]);
    expect(onQuota).toHaveBeenCalledWith(quota);
  });

  it("TC-019: refusal (hoặc chữ rỗng) → câu soạn sẵn, không liên kết, không thẻ", async () => {
    const card = parseCard(apiCard());
    const reply = await make(async () =>
      answer({ kind: "refusal", text: "", card, action: "handoff" }),
    ).reply(ask, ctx, signal);
    expect(reply.text).toBe(AI_REFUSAL_TEXT);
    expect(reply.links).toEqual([]);
    expect(reply.ai?.card).toBeNull();
    expect(reply.action).toBeUndefined();
    const empty = await make(async () => answer({ text: "  " })).reply(ask, ctx, signal);
    expect(empty.text).toBe(AI_REFUSAL_TEXT);
  });

  it("cắt chữ quá 800 ký tự; thẻ thành CardView PENDING", async () => {
    const card = parseCard(apiCard());
    const reply = await make(async () => answer({ text: "a".repeat(900), card, links: [] })).reply(
      ask,
      ctx,
      signal,
    );
    expect(reply.text).toHaveLength(800);
    expect(reply.ai?.card?.status).toBe("PENDING");
  });

  it("hết lượt đã biết và chưa tới giờ mở lại → không gọi mạng", async () => {
    const askFn = vi.fn();
    const source = make(askFn, {
      getQuota: () => ({ ...quota, remaining: 0 }),
      now: () => Date.parse("2026-12-10T10:00:00.000Z"),
    });
    await expect(source.reply(ask, ctx, signal)).rejects.toMatchObject({
      notice: { text: AI_QUOTA_TEXT },
    });
    expect(askFn).not.toHaveBeenCalled();
    // Sau 00:00 giờ VN (17:00 UTC) gọi lại bình thường
    const later = make(askFn.mockResolvedValue(answer()), {
      getQuota: () => ({ ...quota, remaining: 0 }),
      now: () => Date.parse("2026-12-10T17:00:00.000Z"),
    });
    await later.reply(ask, ctx, signal);
    expect(askFn).toHaveBeenCalledTimes(1);
  });

  it("huỷ (AbortError) đi thẳng, không thành thông báo", async () => {
    const controller = new AbortController();
    controller.abort();
    const source = make(async () => {
      throw new DOMException("aborted", "AbortError");
    });
    await expect(source.reply(ask, ctx, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

describe("withFallback (TC-088, TC-131)", () => {
  const failWith = (error: unknown, extra: Parameters<typeof createAiSource>[1] = {}) =>
    withFallback(
      make(async () => {
        throw error;
      }, extra),
      scriptedSource,
      () => true,
    );

  it.each([
    [
      "503 AI_UNAVAILABLE",
      new ApiError(503, "AI_UNAVAILABLE", "x", { reason: "BUDGET" }),
      AI_UNAVAILABLE_TEXT,
    ],
    ["mất mạng", new ApiError(0, NETWORK_ERROR, "x"), AI_UNAVAILABLE_TEXT],
    ["quá 20 giây", new ApiError(0, AI_TIMEOUT, "x"), AI_UNAVAILABLE_TEXT],
    ["429 TOO_MANY_REQUESTS", new ApiError(429, "TOO_MANY_REQUESTS", "x"), AI_RATE_TEXT],
    ["429 AI_QUOTA_EXCEEDED", new ApiError(429, "AI_QUOTA_EXCEEDED", "x", {}), AI_QUOTA_TEXT],
    ["lỗi lạ", new Error("boom"), AI_UNAVAILABLE_TEXT],
  ])("%s → câu tiếng Việt, linh vật xin lỗi, không lộ mã", async (_name, error, text) => {
    const reply = await failWith(error).reply(ask, ctx, signal);
    expect(reply.text).toBe(text);
    expect(reply.ai?.notice).toBe(true);
    expect(reply.text).not.toMatch(/\d{3}|AI_|NETWORK/);
  });

  it("429 hết lượt: ghi nhớ resetAt để lần sau khỏi gọi mạng", async () => {
    const onQuota = vi.fn();
    await failWith(new ApiError(429, "AI_QUOTA_EXCEEDED", "x", { resetAt: quota.resetAt }), {
      onQuota,
    }).reply(ask, ctx, signal);
    expect(onQuota).toHaveBeenCalledWith({ limit: 0, remaining: 0, resetAt: quota.resetAt });
  });

  it("401 SESSION_EXPIRED: thông báo + nút Đăng nhập + báo làm mới phiên", async () => {
    const onSessionExpired = vi.fn();
    const reply = await failWith(new ApiError(401, "SESSION_EXPIRED", "x"), {
      onSessionExpired,
    }).reply(ask, ctx, signal);
    expect(reply.action).toBe("login");
    expect(onSessionExpired).toHaveBeenCalled();
  });

  it("400 BAD_REQUEST → nguồn soạn sẵn trả lời ('chưa hiểu'), không mất tin", async () => {
    const reply = await failWith(new ApiError(400, "BAD_REQUEST", "x")).reply(ask, ctx, signal);
    expect(reply.kind).toBe("fallback");
  });

  it("bấm menu → luôn soạn sẵn, không gọi AI; AI không khả dụng → soạn sẵn như cũ", async () => {
    const askFn = vi.fn().mockResolvedValue(answer());
    const ai = make(askFn);
    const menu = await withFallback(ai, scriptedSource, () => true).reply(
      { type: "menu", intentId: "cancel-policy" },
      ctx,
      signal,
    );
    expect(menu.kind).toBe("answer");
    const off = await withFallback(ai, scriptedSource, async () => false).reply(
      { type: "text", text: "huỷ đơn" },
      ctx,
      signal,
    );
    expect(off.kind).toBe("answer");
    expect(askFn).not.toHaveBeenCalled();
  });

  it("AbortError không bị đổi thành thông báo", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      failWith(new DOMException("a", "AbortError")).reply(ask, ctx, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("noticeReply: nội dung đánh dấu notice", () => {
    expect(noticeReply("xin lỗi").ai?.notice).toBe(true);
  });
});
