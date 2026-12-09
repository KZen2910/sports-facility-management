import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../lib/logger";
import { MAX_DELAYED, clearDelayed, delayedCount, scheduleDelayed } from "./delayed";
import { notifyAfter } from "./notify";

// admin-calendar-dnd TC-115 (unit, không DB): notifyAfter giữ tối đa MAX_DELAYED hẹn giờ, hẹn thứ
// 501 bị bỏ kèm log `skipped reason=queue_full`, không ném lỗi, timer unref.

afterEach(() => {
  clearDelayed();
  vi.restoreAllMocks();
});

describe("TC-115: notifyAfter", () => {
  it("501 hẹn giờ: hẹn thứ 501 bị bỏ, log queue_full, không ném lỗi", () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    for (let i = 0; i < MAX_DELAYED; i++) {
      notifyAfter({ kind: "BOOKING_RESCHEDULED", bookingId: i + 1, moveId: i + 1 }, 60_000);
    }
    expect(delayedCount()).toBe(MAX_DELAYED);
    expect(() =>
      notifyAfter({ kind: "BOOKING_RESCHEDULED", bookingId: 999, moveId: 999 }, 60_000),
    ).not.toThrow();
    expect(delayedCount()).toBe(MAX_DELAYED);
    const lines = info.mock.calls.map((c) => String(c[0]));
    expect(
      lines.some(
        (l) =>
          l.includes("kind=BOOKING_RESCHEDULED ref=booking:999") && l.includes("reason=queue_full"),
      ),
    ).toBe(true);
  });

  it("timer gọi unref (không giữ tiến trình sống)", () => {
    const spy = vi.spyOn(globalThis, "setTimeout");
    expect(scheduleDelayed(() => undefined, 60_000)).toBe(true);
    const handle = spy.mock.results[0]?.value as NodeJS.Timeout;
    expect(handle.hasRef()).toBe(false);
  });

  it("đến giờ thì chạy đúng một lần rồi giải phóng chỗ", () => {
    vi.useFakeTimers();
    try {
      const run = vi.fn();
      scheduleDelayed(run, 45_000);
      expect(delayedCount()).toBe(1);
      vi.advanceTimersByTime(44_999);
      expect(run).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(run).toHaveBeenCalledTimes(1);
      expect(delayedCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
