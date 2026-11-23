import type { StaffBooking, StaffCourt, StaffSchedule, StaffScheduleResponse } from "./types";

// Dữ liệu mẫu cho test lịch nhân viên: hôm nay Thứ Năm 19/11/2026, Sao Mai mở 06:00 – 23:00,
// đơn #101 18:00 – 19:30 (11:00Z – 12:30Z) của "Nguyễn Văn An" (requirements, ví dụ chung).

export const SERVER_TIME = "2026-11-19T10:45:00.000Z"; // 17:45 VN

export const booking = (overrides: Partial<StaffBooking> = {}): StaffBooking => ({
  id: 101,
  startAt: "2026-11-19T11:00:00.000Z",
  endAt: "2026-11-19T12:30:00.000Z",
  startTime: "18:00",
  endTime: "19:30",
  status: "CONFIRMED",
  totalPrice: "270000",
  customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
  recurring: null,
  checkIn: { opensAt: "2026-11-19T10:30:00.000Z", closesAt: "2026-11-19T12:30:00.000Z" },
  checkedInAt: null,
  checkedInBy: null,
  ...overrides,
});

export const court = (overrides: Partial<StaffCourt> = {}): StaffCourt => ({
  id: 5,
  name: "Sân 1",
  isActive: true,
  sport: { id: 2, name: "Pickleball" },
  bookings: [booking()],
  ...overrides,
});

export const schedule = (overrides: Partial<StaffSchedule> = {}): StaffSchedule => ({
  date: "2026-11-19",
  venue: {
    id: 2,
    slug: "clb-pickleball-sao-mai",
    name: "CLB Pickleball Sao Mai",
    isActive: true,
    openTime: "06:00",
    closeTime: "23:00",
  },
  slotMinutes: 30,
  gridStart: "06:00",
  gridEnd: "23:00",
  summary: { total: 1, checkedIn: 0 },
  courts: [court()],
  ...overrides,
});

export const scheduleResponse = (
  overrides: Partial<StaffSchedule> = {},
  serverTime = SERVER_TIME,
): StaffScheduleResponse => ({ data: schedule(overrides), meta: { serverTime } });
