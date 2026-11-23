import { describe, expect, it } from "vitest";
import { booking, court } from "@/features/staff-schedule/fixtures";
import {
  calendarHref,
  dayColumnLabel,
  pickDay,
  pickVenueId,
  pickWeek,
  toDaySchedule,
  weekDays,
  weekStartOf,
} from "./calendar";
import type { AdminCalendar } from "./types";

// admin-bookings TC-102 (bắt buộc). Chạy cả `TZ=America/New_York npx vitest run calendar` – mọi phép
// tính là chuỗi ngày VN nên kết quả giống hệt.

const calendar = (courts: AdminCalendar["courts"]): AdminCalendar => ({
  weekStart: "2026-11-23",
  days: weekDays("2026-11-23"),
  venue: {
    id: 2,
    slug: "cum-abc",
    name: "Cụm ABC",
    isActive: true,
    openTime: "06:00",
    closeTime: "23:00",
  },
  slotMinutes: 30,
  gridStart: "06:00",
  gridEnd: "24:00",
  summary: { total: 2, checkedIn: 0, totalAmount: "500000" },
  courts,
});

describe("TC-102 tuần, ngày", () => {
  it.each([
    ["2026-11-23", "2026-11-23"], // Thứ Hai
    ["2026-11-26", "2026-11-23"], // Thứ Năm
    ["2026-11-29", "2026-11-23"], // Chủ Nhật
    ["2026-11-30", "2026-11-30"],
    ["2027-01-01", "2026-12-28"], // qua năm
  ])("weekStartOf(%s) = %s", (date, expected) => {
    expect(weekStartOf(date)).toBe(expected);
  });

  it("weekDays: 7 ngày Thứ Hai → Chủ Nhật", () => {
    expect(weekDays("2026-11-23")).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
  });

  it("pickWeek: hợp lệ → Thứ Hai; sai / ngoài 2000–2099 → tuần này", () => {
    expect(pickWeek("2026-11-26", "2026-12-02")).toBe("2026-11-23");
    expect(pickWeek("abc", "2026-12-02")).toBe("2026-11-30");
    expect(pickWeek("2100-01-04", "2026-12-02")).toBe("2026-11-30");
    expect(pickWeek(null, "2026-12-02")).toBe("2026-11-30");
  });

  it("pickDay: ngày trong tuần → giữ; ngoài / sai / không có → hôm nay nếu thuộc tuần, không thì Thứ Hai", () => {
    expect(pickDay("2026-11-23", "2026-11-27", "2026-11-25")).toBe("2026-11-27");
    expect(pickDay("2026-11-23", "2026-12-01", "2026-11-25")).toBe("2026-11-25");
    expect(pickDay("2026-11-23", "abc", "2026-11-25")).toBe("2026-11-25");
    expect(pickDay("2026-11-23", null, "2026-12-03")).toBe("2026-11-23");
    expect(pickDay("2026-11-23", undefined, null)).toBe("2026-11-23");
  });

  it("nhãn cột: T2 23/11, CN 29/11", () => {
    expect(dayColumnLabel("2026-11-23")).toBe("T2 23/11");
    expect(dayColumnLabel("2026-11-29")).toBe("CN 29/11");
  });
});

describe("TC-102 toDaySchedule", () => {
  it("chỉ đơn của ngày VN đó (23:00–24:00 CN có, 00:00 Thứ Hai tuần sau không), giữ gridStart/End", () => {
    const lateSunday = booking({
      id: 1,
      startAt: "2026-11-29T16:00:00.000Z", // 23:00 VN CN 29/11
      endAt: "2026-11-29T17:00:00.000Z",
      startTime: "23:00",
      endTime: "24:00",
    });
    const mondayNext = booking({
      id: 2,
      startAt: "2026-11-29T17:00:00.000Z", // 00:00 VN Thứ Hai 30/11
      endAt: "2026-11-29T18:00:00.000Z",
      startTime: "00:00",
      endTime: "01:00",
    });
    const day = toDaySchedule(
      calendar([court({ bookings: [lateSunday, mondayNext] })]),
      "2026-11-29",
    );
    expect(day.date).toBe("2026-11-29");
    expect(day.courts[0].bookings.map((b) => b.id)).toEqual([1]);
    expect(day.gridStart).toBe("06:00");
    expect(day.gridEnd).toBe("24:00");
    expect(day.summary).toEqual({ total: 1, checkedIn: 0 });
  });
});

describe("TC-102 pickVenueId", () => {
  const venues = [{ id: 3 }, { id: 1 }];
  it("param đúng dạng → giữ (kể cả không có trong danh sách: cụm ngừng)", () => {
    expect(pickVenueId(venues, "1")).toBe(1);
    expect(pickVenueId(venues, "9")).toBe(9);
  });
  it("sai / không có → cụm đầu; danh sách rỗng → null", () => {
    expect(pickVenueId(venues, "abc")).toBe(3);
    expect(pickVenueId(venues, null)).toBe(3);
    expect(pickVenueId([], "1")).toBeNull();
  });
});

describe("calendarHref", () => {
  it("ghi cụm, tuần, ngày, bookingId", () => {
    expect(calendarHref({ venueId: 2, week: "2026-11-23" })).toBe(
      "/admin/calendar?venueId=2&week=2026-11-23",
    );
    expect(calendarHref({ venueId: 2, week: "2026-11-23", day: "2026-11-25", bookingId: 7 })).toBe(
      "/admin/calendar?venueId=2&week=2026-11-23&day=2026-11-25&bookingId=7",
    );
    expect(calendarHref({ venueId: null, week: null })).toBe("/admin/calendar");
  });
});
