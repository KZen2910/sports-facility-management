import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../lib/logger";
import {
  MAX_DELAYED,
  MAX_DELAYED_CUSTOMER,
  MAX_DELAYED_PER_OWNER,
  clearDelayed,
  delayedCount,
  scheduleDelayed,
} from "./delayed";
import { notifyAfter } from "./notify";

// admin-calendar-dnd TC-115 (unit, không DB): notifyAfter giữ tối đa MAX_DELAYED hẹn giờ, hẹn thứ
// 501 bị bỏ kèm log `skipped reason=queue_full`, không ném lỗi, timer unref.

afterEach(() => {
  clearDelayed();
  vi.restoreAllMocks();
});

describe("TC-115: notifyAfter", () => {
  it("501 hẹn giờ: hẹn thứ 501 bị bỏ, log queue_full, không ném lỗi", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    for (let i = 0; i < MAX_DELAYED; i++) {
      notifyAfter({ kind: "BOOKING_RESCHEDULED", bookingId: i + 1, moveId: i + 1 }, 60_000);
    }
    expect(delayedCount()).toBe(MAX_DELAYED);
    expect(() =>
      notifyAfter({ kind: "BOOKING_RESCHEDULED", bookingId: 999, moveId: 999 }, 60_000),
    ).not.toThrow();
    expect(delayedCount()).toBe(MAX_DELAYED);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(
      lines.some(
        (l) =>
          l.includes("kind=BOOKING_RESCHEDULED ref=booking:999") && l.includes("reason=queue_full"),
      ),
    ).toBe(true);
  });

  it("timer gọi unref (không giữ tiến trình sống)", () => {
    const spy = vi.spyOn(globalThis, "setTimeout");
    expect(scheduleDelayed(() => undefined, 60_000)).toBe("scheduled");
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

describe("TB-1: gộp theo đơn và hạn mức theo Quản lý", () => {
  const ev = (bookingId: number, moveId = bookingId) =>
    ({ kind: "BOOKING_RESCHEDULED", bookingId, moveId }) as const;

  it("TC-184: hẹn mới cùng đơn thay hẹn cũ: chỉ còn 1 hẹn, hẹn cũ không chạy", () => {
    vi.useFakeTimers();
    try {
      const first = vi.fn();
      const second = vi.fn();
      expect(scheduleDelayed(first, 45_000, { key: "b:1", owner: 7 })).toBe("scheduled");
      expect(scheduleDelayed(second, 45_000, { key: "b:1", owner: 7 })).toBe("scheduled");
      expect(delayedCount()).toBe(1);
      vi.advanceTimersByTime(45_000);
      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("TC-185: dời lại cùng đơn nhiều lần không làm đầy hạn mức của Quản lý", () => {
    for (let i = 0; i < MAX_DELAYED_PER_OWNER * 3; i++) {
      notifyAfter(ev(1, i + 1), 60_000, { owner: 7 });
    }
    expect(delayedCount()).toBe(1);
  });

  it("TC-186: mỗi Quản lý tối đa 60 hẹn; hẹn 61 bị bỏ kèm warn owner_limit; Quản lý khác vẫn hẹn được", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    for (let i = 0; i < MAX_DELAYED_PER_OWNER; i++) {
      notifyAfter(ev(i + 1), 60_000, { owner: 7 });
    }
    expect(delayedCount()).toBe(MAX_DELAYED_PER_OWNER);
    expect(() => notifyAfter(ev(1000), 60_000, { owner: 7 })).not.toThrow();
    expect(delayedCount()).toBe(MAX_DELAYED_PER_OWNER);
    expect(
      warn.mock.calls.some((c) => {
        const line = String(c[0]);
        return line.includes("ref=booking:1000") && line.includes("reason=owner_limit");
      }),
    ).toBe(true);
    notifyAfter(ev(2000), 60_000, { owner: 8 });
    expect(delayedCount()).toBe(MAX_DELAYED_PER_OWNER + 1);
  });

  it("TC-187: hẹn chạy xong thì trả chỗ cho Quản lý", () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < MAX_DELAYED_PER_OWNER; i++) {
        scheduleDelayed(() => undefined, 1000, { key: `b:${i}`, owner: 7 });
      }
      expect(scheduleDelayed(() => undefined, 1000, { key: "b:x", owner: 7 })).toBe("owner_limit");
      vi.advanceTimersByTime(1000);
      expect(scheduleDelayed(() => undefined, 1000, { key: "b:x", owner: 7 })).toBe("scheduled");
    } finally {
      vi.useRealTimers();
    }
  });

  it("L-1: hẹn do khách tối đa MAX_DELAYED_CUSTOMER; hẹn của Quản lý vẫn còn chỗ", () => {
    for (let i = 0; i < MAX_DELAYED_CUSTOMER; i++) {
      expect(
        scheduleDelayed(() => undefined, 60_000, {
          key: `c:${i}`,
          owner: 1000 + i,
          fromCustomer: true,
        }),
      ).toBe("scheduled");
    }
    expect(
      scheduleDelayed(() => undefined, 60_000, { key: "c:x", owner: 5, fromCustomer: true }),
    ).toBe("customer_limit");
    // Quản lý vẫn hẹn được tới trần chung
    for (let i = 0; i < MAX_DELAYED - MAX_DELAYED_CUSTOMER; i++) {
      expect(scheduleDelayed(() => undefined, 60_000, { key: `a:${i}`, owner: 1 + (i % 50) })).toBe(
        "scheduled",
      );
    }
    expect(delayedCount()).toBe(MAX_DELAYED);
  });

  it("L-1: hẹn khách chạy xong thì trả chỗ", () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < MAX_DELAYED_CUSTOMER; i++) {
        scheduleDelayed(() => undefined, 1000, { key: `c:${i}`, fromCustomer: true });
      }
      vi.advanceTimersByTime(1000);
      expect(scheduleDelayed(() => undefined, 1000, { key: "c:y", fromCustomer: true })).toBe(
        "scheduled",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
