// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECURRING_PREVIEW_KEY } from "./api";
import {
  PREVIEW_REFRESH_WINDOW_MS,
  useRecurringPreviewRefresh,
} from "./use-recurring-preview-refresh";

// realtime-slots TC-K22: xem trước chuỗi tải lại tối đa 1 lần / 20 giây (≤ 45 / 15 phút); `ready` tải ngay.

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-15T11:00:00.000Z"));
  vi.spyOn(Math, "random").mockReturnValue(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(active = true) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => useRecurringPreviewRefresh({ active, sessionDates: ["2026-11-17", "2026-11-24"] }),
    { wrapper },
  );
  return { invalidate, ...hook };
}

describe("realtime-slots useRecurringPreviewRefresh", () => {
  it("TC-K22: cửa sổ gộp là 20 giây", () => {
    expect(PREVIEW_REFRESH_WINDOW_MS).toBe(20_000);
  });

  it("TC-K22: 5 sự kiện trúng buổi +7 trong 20 giây → tối đa 1 lần / 20 giây", () => {
    const { invalidate, result } = setup();
    // Lần đầu: ngay (0 jitter)
    act(() => result.current.onSlots({ type: "slots", scope: "dates", dates: ["2026-11-24"] }));
    act(() => void vi.advanceTimersByTime(0));
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: RECURRING_PREVIEW_KEY });
    for (let i = 0; i < 5; i += 1) {
      act(() => void vi.advanceTimersByTime(3000));
      act(() => result.current.onSlots({ type: "slots", scope: "dates", dates: ["2026-11-24"] }));
    }
    expect(invalidate).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(5000));
    expect(invalidate).toHaveBeenCalledTimes(2);
    // 15 phút liên tục: không quá 45 lần
    for (let second = 0; second < 900; second += 1) {
      act(() => result.current.onSlots({ type: "slots", scope: "dates", dates: ["2026-11-24"] }));
      act(() => void vi.advanceTimersByTime(1000));
    }
    expect(invalidate.mock.calls.length).toBeLessThanOrEqual(2 + 45);
  });

  it("sự kiện không trúng buổi nào của chuỗi → không tải lại; `venue` → có", () => {
    const { invalidate, result } = setup();
    act(() => result.current.onSlots({ type: "slots", scope: "dates", dates: ["2026-11-20"] }));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(invalidate).not.toHaveBeenCalled();
    act(() => result.current.onSlots({ type: "slots", scope: "venue" }));
    act(() => void vi.advanceTimersByTime(0));
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("TC-K22: `ready` cũng tải lại xem trước (ngay)", () => {
    const { invalidate, result } = setup();
    act(() => result.current.onReady());
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("chế độ Một lần (active = false): không làm gì", () => {
    const { invalidate, result } = setup(false);
    act(() => result.current.onReady());
    act(() => result.current.onSlots({ type: "slots", scope: "venue" }));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(invalidate).not.toHaveBeenCalled();
  });
});
