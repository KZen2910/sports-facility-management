import { describe, expect, it } from "vitest";
import { makeAvailability, makeCells } from "@/features/browse/availability-fixtures";
import type { BookingSelection } from "./types";
import { deriveSelection } from "./use-booking-selection";

// realtime-slots TC-K17 (phần hàm thuần): khi `hold`, deriveSelection không bỏ giờ, không hạ thời lượng.

const courts = [{ id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } }];
const sel: BookingSelection = {
  courtId: 5,
  date: "2026-12-12",
  start: "18:00",
  duration: 90,
  mode: "once",
  weeks: 4,
};
const booked = makeAvailability("2026-12-12", [
  { id: 5, cells: makeCells({ "18:00": "BOOKED", "18:30": "BOOKED", "19:00": "BOOKED" }) },
]);
const partly = makeAvailability("2026-12-12", [{ id: 5, cells: makeCells({ "19:00": "BOOKED" }) }]);

describe("realtime-slots deriveSelection với hold", () => {
  it("không hold: giờ bị đặt → bỏ; mất một phần → hạ thời lượng (hành vi cũ khi khách tự đổi)", () => {
    expect(deriveSelection(sel, courts, booked, undefined).start).toBeNull();
    const d = deriveSelection(sel, courts, partly, undefined);
    expect(d.start).toBe("18:00");
    expect(d.duration).toBe(60);
  });

  it("hold: giữ giờ và thời lượng dù lưới đã đổi", () => {
    const a = deriveSelection(sel, courts, booked, undefined, true);
    expect(a.start).toBe("18:00");
    expect(a.duration).toBe(90);
    const b = deriveSelection(sel, courts, partly, undefined, true);
    expect(b.start).toBe("18:00");
    expect(b.duration).toBe(90);
  });

  it("hold khi lưới chưa tải vẫn chưa xác nhận giờ (start null)", () => {
    expect(deriveSelection(sel, courts, null, undefined, true).start).toBeNull();
  });
});
