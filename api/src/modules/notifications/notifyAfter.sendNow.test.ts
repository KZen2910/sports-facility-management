import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../lib/logger";
import { MAX_DELAYED, MAX_DELAYED_PER_OWNER, clearDelayed, delayedCount } from "./delayed";
import { enqueue } from "./dispatcher";
import { notifyAfter } from "./notify";

// ux-power TL-5 (TC-079..TC-081, unit, không DB): hàng đợi hẹn giờ đầy thì email huỷ (onFull
// "sendNow") được gửi NGAY và log warn, không ném lỗi; email đổi lịch (mặc định) vẫn bị bỏ.
vi.mock("./dispatcher", async (importOriginal) => {
  const original = await importOriginal<typeof import("./dispatcher")>();
  return { ...original, enqueue: vi.fn() };
});

const cancelEvent = (id: number) =>
  ({ kind: "BOOKING_CANCELLED_BY_ADMIN", bookingId: id, statusEventId: id }) as const;
const resched = (id: number) =>
  ({ kind: "BOOKING_RESCHEDULED", bookingId: id, moveId: id }) as const;

afterEach(() => {
  clearDelayed();
  vi.mocked(enqueue).mockClear();
  vi.restoreAllMocks();
});

describe("TC-079: hàng đợi đầy (queue_full)", () => {
  it("500 hẹn đầy rồi huỷ → email huỷ gửi ngay + warn, không ném lỗi", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    for (let i = 0; i < MAX_DELAYED; i++) notifyAfter(resched(i + 1), 60_000);
    expect(delayedCount()).toBe(MAX_DELAYED);
    expect(() =>
      notifyAfter(cancelEvent(9999), 45_000, { owner: 1, onFull: "sendNow" }),
    ).not.toThrow();
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(cancelEvent(9999));
    expect(delayedCount()).toBe(MAX_DELAYED);
    expect(warn.mock.calls.some((c) => String(c[0]).includes("BOOKING_CANCELLED_BY_ADMIN"))).toBe(
      true,
    );
  });
});

describe("TC-080: một người có quá nhiều hẹn chờ (owner_limit)", () => {
  it("60 hẹn của một Quản lý rồi huỷ thêm → gửi ngay + warn", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    for (let i = 0; i < MAX_DELAYED_PER_OWNER; i++) {
      notifyAfter(resched(i + 1), 60_000, { owner: 7 });
    }
    notifyAfter(cancelEvent(5000), 45_000, { owner: 7, onFull: "sendNow" });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(cancelEvent(5000));
    expect(warn).toHaveBeenCalled();
  });

  it("còn chỗ → chỉ hẹn giờ, không gửi ngay", () => {
    notifyAfter(cancelEvent(1), 45_000, { owner: 7, onFull: "sendNow" });
    expect(enqueue).not.toHaveBeenCalled();
    expect(delayedCount()).toBe(1);
  });
});

describe("TC-081: email đổi lịch của bước 22 giữ hành vi cũ", () => {
  it("hàng đợi đầy → bỏ thư (không gửi ngay), log skipped", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    for (let i = 0; i < MAX_DELAYED; i++) notifyAfter(resched(i + 1), 60_000);
    notifyAfter(resched(99_999), 60_000);
    expect(enqueue).not.toHaveBeenCalled();
    expect(warn.mock.calls.some((c) => String(c[0]).includes("reason=queue_full"))).toBe(true);
  });
});
