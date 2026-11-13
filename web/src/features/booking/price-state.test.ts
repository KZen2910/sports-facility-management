import { describe, expect, it, vi } from "vitest";
import { derivePriceState, type PriceStateInput, type QuoteStatus } from "./price-state";
import type { Quote } from "./types";

// Thẻ "Chi phí" (design booking 4.5, review Nên sửa 4): mỗi nhánh của derivePriceState.

const QUOTE: Quote = {
  courtId: 5,
  startAt: "2026-11-13T11:00:00.000Z",
  endAt: "2026-11-13T12:00:00.000Z",
  durationMinutes: 60,
  totalPrice: "300000",
  breakdown: [{ start: "18:00", end: "19:00", pricePerHour: "300000", amount: "300000" }],
};

const idle: QuoteStatus = {
  isError: false,
  isFetching: false,
  isPlaceholderData: false,
  error: null,
};

const input = (patch: Partial<PriceStateInput> = {}): PriceStateInput => ({
  hasCourt: true,
  start: "18:00",
  waitingForGrid: false,
  quote: idle,
  quoteData: QUOTE,
  onRetry: vi.fn(),
  ...patch,
});

describe("derivePriceState", () => {
  it("chưa chọn sân → no-court (dù có báo giá cũ)", () => {
    expect(derivePriceState(input({ hasCourt: false }))).toEqual({ kind: "no-court" });
  });

  it("chưa có giờ hợp lệ → no-start; giờ trên URL đang chờ lưới → loading", () => {
    expect(derivePriceState(input({ start: null }))).toEqual({ kind: "no-start" });
    expect(derivePriceState(input({ start: null, waitingForGrid: true }))).toEqual({
      kind: "loading",
    });
  });

  it("lỗi báo giá (không đang gọi lại) → error kèm onRetry", () => {
    const onRetry = vi.fn();
    const error = new Error("x");
    const state = derivePriceState(
      input({ quote: { ...idle, isError: true, error }, onRetry, quoteData: undefined }),
    );
    expect(state).toEqual({ kind: "error", error, onRetry });
  });

  it("lỗi nhưng đang gọi lại (bấm Thử lại) → không hiện khối lỗi", () => {
    const state = derivePriceState(
      input({ quote: { ...idle, isError: true, isFetching: true, error: new Error("x") } }),
    );
    expect(state).toEqual({ kind: "ready", quote: QUOTE, stale: true });
    expect(
      derivePriceState(
        input({
          quote: { ...idle, isError: true, isFetching: true, error: null },
          quoteData: undefined,
        }),
      ),
    ).toEqual({ kind: "loading" });
  });

  it("có báo giá: stale khi là dữ liệu tạm (placeholder) hoặc đang tải lại (TC-137)", () => {
    expect(derivePriceState(input())).toEqual({ kind: "ready", quote: QUOTE, stale: false });
    expect(derivePriceState(input({ quote: { ...idle, isPlaceholderData: true } }))).toMatchObject({
      kind: "ready",
      stale: true,
    });
    expect(derivePriceState(input({ quote: { ...idle, isFetching: true } }))).toMatchObject({
      stale: true,
    });
  });

  it("chưa có báo giá nào → loading", () => {
    expect(derivePriceState(input({ quoteData: undefined }))).toEqual({ kind: "loading" });
  });
});
