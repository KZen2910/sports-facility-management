import { describe, expect, it } from "vitest";
import { booking, court, schedule } from "./fixtures";
import { hasBooking, parseBookingParam } from "./use-deep-linked-booking";

// ux-power FE-11: đọc ?bookingId= từ Tìm nhanh (hàm thuần; luồng mở bảng nằm ở staff-schedule-page.test.tsx).

describe("parseBookingParam", () => {
  it("chỉ nhận số nguyên dương trong INT", () => {
    expect(parseBookingParam("101")).toBe(101);
    expect(parseBookingParam("000101")).toBe(101);
    for (const bad of [
      null,
      "",
      "abc",
      "1e3",
      "-5",
      "0",
      "1.5",
      " 7",
      "2147483648",
      "12345678901",
    ]) {
      expect(parseBookingParam(bad)).toBeNull();
    }
  });
});

describe("hasBooking", () => {
  it("tìm đơn trong mọi sân của lịch", () => {
    const data = schedule({
      courts: [
        court({ bookings: [booking({ id: 1 })] }),
        court({ id: 6, bookings: [booking({ id: 2 })] }),
      ],
    });
    expect(hasBooking(data, 2)).toBe(true);
    expect(hasBooking(data, 3)).toBe(false);
  });
});
