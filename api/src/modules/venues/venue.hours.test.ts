import { describe, expect, it } from "vitest";
import { countOutsideHours } from "./venue.hours";

// TC-080..TC-082: đếm đơn ngoài khung giờ mở cửa theo giờ Việt Nam (BR-05, ADR-0004).

// Giờ VN (UTC+7) của ngày 2026-11-10 → khoảng UTC
const vn = (start: string, end: string) => {
  const toUtc = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return new Date(Date.UTC(2026, 10, 10, (h ?? 0) - 7, m ?? 0));
  };
  return { startAt: toUtc(start), endAt: toUtc(end) };
};

describe("countOutsideHours", () => {
  it("TC-080: chạm mép là trong khung, lố một phía là ngoài khung", () => {
    const bookings = [
      vn("06:00", "07:00"),
      vn("06:30", "07:30"),
      vn("07:00", "08:00"),
      vn("21:00", "22:00"),
      vn("21:30", "22:30"),
      vn("22:00", "23:00"),
    ];
    expect(countOutsideHours(bookings, "07:00", "22:00")).toBe(4);
  });

  it("TC-081: đơn 23:00–24:00 (16:00Z–17:00Z) trong khung tới 24:00, ngoài khung tới 23:30", () => {
    const booking = {
      startAt: new Date("2026-11-10T16:00:00Z"),
      endAt: new Date("2026-11-10T17:00:00Z"),
    };
    expect(countOutsideHours([booking], "06:00", "24:00")).toBe(0);
    expect(countOutsideHours([booking], "06:00", "23:30")).toBe(1);
  });

  it("TC-082: dùng giờ VN, không dùng giờ UTC", () => {
    // 06:00–07:00 VN ngày 11/11 = 23:00Z–00:00Z ngày 10/11
    const booking = {
      startAt: new Date("2026-11-10T23:00:00Z"),
      endAt: new Date("2026-11-11T00:00:00Z"),
    };
    expect(countOutsideHours([booking], "06:30", "23:00")).toBe(1);
    expect(countOutsideHours([booking], "06:00", "23:00")).toBe(0);
  });

  it("đơn kéo qua nửa đêm VN luôn ngoài khung; danh sách rỗng → 0", () => {
    const booking = {
      startAt: new Date("2026-11-10T16:00:00Z"), // 23:00 VN
      endAt: new Date("2026-11-10T18:00:00Z"), // 01:00 VN hôm sau
    };
    expect(countOutsideHours([booking], "00:00", "24:00")).toBe(1);
    expect(countOutsideHours([], "07:00", "22:00")).toBe(0);
  });
});
