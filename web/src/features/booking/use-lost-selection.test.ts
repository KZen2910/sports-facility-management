import { describe, expect, it } from "vitest";
import { makeAvailability, makeCells } from "@/features/browse/availability-fixtures";
import type { BookingSelection } from "./types";
import { advanceTracker, EMPTY_TRACKER } from "./use-lost-selection";

// realtime-slots TC-K05, K17: phân biệt "lưới đổi" với "khách tự đổi lựa chọn" (hàm thuần advanceTracker).

const D = "2026-12-12";
const sel: BookingSelection = {
  courtId: 5,
  date: D,
  start: "18:00",
  duration: 90,
  mode: "once",
  weeks: 4,
};
const free = makeAvailability(D, [{ id: 5, cells: makeCells() }]);
const partlyBooked = () =>
  makeAvailability(D, [{ id: 5, cells: makeCells({ "19:00": "BOOKED" }) }]);
const input = (grid: typeof free | null, s = sel, hold = false) => ({
  grid,
  sel: s,
  date: D,
  start: s.start,
  duration: s.duration,
  hold,
});

describe("realtime-slots advanceTracker", () => {
  it("chưa có lưới: không đổi gì (cùng tham chiếu)", () => {
    const result = advanceTracker(EMPTY_TRACKER, input(null));
    expect(result.tracker).toBe(EMPTY_TRACKER);
    expect(result.lostNow).toBeNull();
  });

  it("lưới mới mà lựa chọn y nguyên → mất giờ, tracker nhớ start = null và giữ `lost`", () => {
    const first = advanceTracker(EMPTY_TRACKER, input(free)).tracker;
    const { tracker, lostNow } = advanceTracker(first, input(partlyBooked()));
    expect(lostNow).toMatchObject({ start: "18:00", duration: 90, reason: "BOOKED" });
    expect(tracker.lost).toEqual(lostNow);
    expect(tracker.key).toBe("5|2026-12-12|null|90");
  });

  it("TC-K05: khách đổi lựa chọn khi lưới chưa đổi → nhận lựa chọn mới làm mốc; lưới đổi sau đó mới báo", () => {
    const first = advanceTracker(EMPTY_TRACKER, input(free)).tracker;
    const changed = { ...sel, duration: 60 };
    const adopted = advanceTracker(first, input(free, changed));
    expect(adopted.lostNow).toBeNull();
    expect(adopted.tracker.key).toBe("5|2026-12-12|18:00|60");
    // 18:30 bị đặt chạm khoảng 18:00–19:00 mới của khách
    const after = makeAvailability(D, [{ id: 5, cells: makeCells({ "18:30": "BOOKED" }) }]);
    expect(advanceTracker(adopted.tracker, input(after, changed)).lostNow?.reason).toBe("BOOKED");
  });

  it("lưới đổi cùng lúc với lựa chọn (khách vừa bấm): không báo", () => {
    const first = advanceTracker(EMPTY_TRACKER, input(free)).tracker;
    const changed = { ...sel, start: "19:00" };
    expect(advanceTracker(first, input(partlyBooked(), changed)).lostNow).toBeNull();
  });

  it("TC-K17: hold (đang gửi / chờ Thử lại) không bao giờ báo mất giờ", () => {
    const first = advanceTracker(EMPTY_TRACKER, input(free)).tracker;
    expect(advanceTracker(first, input(partlyBooked(), sel, true)).lostNow).toBeNull();
  });
});
