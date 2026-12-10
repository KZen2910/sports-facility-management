import { afterEach, describe, expect, it, vi } from "vitest";
import { apiCard, errorResponse, jsonResponse } from "../chat-test-utils";
import {
  AI_TIMEOUT,
  ASK_TIMEOUT_MS,
  askAi,
  confirmCard,
  dismissCard,
  fetchAiStatus,
  parseCard,
  priceChangedCard,
} from "./ai-client";
import { ApiError, INVALID_RESPONSE } from "@/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const stub = (...responses: Array<Response | Error>) => {
  const fetchMock = vi.fn();
  for (const r of responses) {
    if (r instanceof Error) fetchMock.mockRejectedValueOnce(r);
    else fetchMock.mockResolvedValueOnce(r);
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const quota = { limit: 30, remaining: 27, resetAt: "2026-12-10T17:00:00.000Z" };

describe("fetchAiStatus (design 2.2)", () => {
  it("đọc available / reason / quota; lệnh GET không cache", async () => {
    const f = stub(jsonResponse({ data: { available: true, reason: null, quota } }));
    await expect(fetchAiStatus()).resolves.toEqual({ available: true, reason: null, quota });
    expect(f.mock.calls[0][0]).toBe("/api/ai/status");
    expect(f.mock.calls[0][1]).toMatchObject({ method: "GET", cache: "no-store" });
  });

  it.each(["OFF", "ROLE", "BUDGET"])("reason %s, quota null", async (reason) => {
    stub(jsonResponse({ data: { available: false, reason, quota: null } }));
    await expect(fetchAiStatus()).resolves.toEqual({ available: false, reason, quota: null });
  });

  it("hết lượt ngày: available true, remaining 0", async () => {
    stub(
      jsonResponse({
        data: { available: true, reason: null, quota: { ...quota, remaining: 0 } },
      }),
    );
    const status = await fetchAiStatus();
    expect(status.available).toBe(true);
    expect(status.quota?.remaining).toBe(0);
  });

  it("sai dạng → INVALID_RESPONSE", async () => {
    stub(jsonResponse({ data: { available: "yes" } }));
    await expect(fetchAiStatus()).rejects.toMatchObject({ code: INVALID_RESPONSE });
  });
});

describe("askAi (design 2.3)", () => {
  const messages = [{ role: "user" as const, text: "tối mai còn sân không" }];

  it("gửi { messages } và đọc kind, text, links, action, card, quota", async () => {
    const f = stub(
      jsonResponse({
        data: {
          kind: "ai",
          text: "Còn 3 sân",
          links: [{ type: "venue", slug: "san-abc", label: "Xem sân ABC" }],
          action: "handoff",
          card: apiCard(),
        },
        meta: { quota },
      }),
    );
    const answer = await askAi(messages);
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toEqual({ messages });
    expect(f.mock.calls[0][1].method).toBe("POST");
    expect(answer.kind).toBe("ai");
    expect(answer.text).toBe("Còn 3 sân");
    expect(answer.links).toEqual([{ type: "venue", slug: "san-abc", label: "Xem sân ABC" }]);
    expect(answer.action).toBe("handoff");
    expect(answer.card?.id).toBe(apiCard().id);
    expect(answer.quota).toEqual(quota);
  });

  it("bỏ liên kết sai dạng / ngoài khoảng, tối đa 2; action lạ → null; card hỏng → null", async () => {
    stub(
      jsonResponse({
        data: {
          kind: "ai",
          text: "ok",
          links: [
            { type: "venue", slug: "../x", label: "Sai" },
            { type: "venue", slug: "san-a1", label: "A" },
            { type: "venue", slug: "san-b2", label: "B" },
            { type: "venue", slug: "san-c3", label: "C" },
          ],
          action: "format-disk",
          card: { id: 1 },
        },
        meta: { quota },
      }),
    );
    const answer = await askAi(messages);
    expect(answer.links.map((l) => l.label)).toEqual(["A", "B"]);
    expect(answer.action).toBeNull();
    expect(answer.card).toBeNull();
  });

  it("refusal giữ kind", async () => {
    stub(
      jsonResponse({
        data: { kind: "refusal", text: "", links: [], action: null, card: null },
        meta: { quota },
      }),
    );
    expect((await askAi(messages)).kind).toBe("refusal");
  });

  it("lỗi API giữ error.code và details", async () => {
    stub(errorResponse(429, "AI_QUOTA_EXCEEDED", { resetAt: quota.resetAt }));
    await expect(askAi(messages)).rejects.toMatchObject({
      status: 429,
      code: "AI_QUOTA_EXCEEDED",
      details: { resetAt: quota.resetAt },
    });
  });

  it("TC-088: quá 20 giây phía web → AI_TIMEOUT; huỷ chủ động → AbortError (không phải timeout)", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      ),
    );
    const slow = askAi(messages);
    const assertion = expect(slow).rejects.toMatchObject({ code: AI_TIMEOUT });
    await vi.advanceTimersByTimeAsync(ASK_TIMEOUT_MS);
    await assertion;

    const controller = new AbortController();
    const cancelled = askAi(messages, controller.signal);
    const cancelAssertion = expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await cancelAssertion;
  });
});

describe("confirmCard / dismissCard (design 2.7, 2.8)", () => {
  const id = apiCard().id;

  it("confirm: POST đúng đường dẫn, trả thẻ DONE", async () => {
    const f = stub(
      jsonResponse({ data: { card: apiCard({ status: "DONE", bookingId: 42 }), booking: {} } }),
    );
    const { card } = await confirmCard(id);
    expect(f.mock.calls[0][0]).toBe(`/api/ai/proposals/${id}/confirm`);
    expect(card.status).toBe("DONE");
    expect(card.bookingId).toBe(42);
  });

  it("confirm: thiếu thẻ trong phản hồi → INVALID_RESPONSE", async () => {
    stub(jsonResponse({ data: {} }));
    await expect(confirmCard(id)).rejects.toBeInstanceOf(ApiError);
  });

  it("PRICE_CHANGED: lấy thẻ mới từ details.card", async () => {
    stub(
      errorResponse(409, "PRICE_CHANGED", {
        totalPrice: "150000",
        card: apiCard({ totalPrice: "150000" }),
      }),
    );
    const error = await confirmCard(id).catch((e: unknown) => e);
    expect(priceChangedCard(error)?.totalPrice).toBe("150000");
    expect(priceChangedCard(new Error("x"))).toBeNull();
  });

  it("dismiss: 204 → không trả gì", async () => {
    const f = stub(jsonResponse(null, 204));
    await expect(dismissCard(id)).resolves.toBeUndefined();
    expect(f.mock.calls[0][0]).toBe(`/api/ai/proposals/${id}/dismiss`);
  });
});

describe("parseCard", () => {
  it("nhận thẻ hợp lệ, bỏ trường thừa", () => {
    const card = apiCard();
    expect(parseCard({ ...card, extra: "x" })).toEqual(card);
  });
  it.each([
    ["status lạ", { status: "HACKED" }],
    ["kind lạ", { kind: "DELETE" }],
    ["giá không phải số", { totalPrice: "abc" }],
    ["giá âm", { totalPrice: "-1" }],
    ["giờ hỏng", { startAt: "không phải ngày" }],
    ["bookingId chuỗi", { bookingId: "5" }],
    ["id rỗng", { id: "" }],
    ["thiếu venue", { venue: null }],
  ])("từ chối: %s", (_name, patch) => {
    expect(parseCard({ ...apiCard(), ...patch })).toBeNull();
  });
});
