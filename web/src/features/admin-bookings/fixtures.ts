import { weekDays } from "./calendar";
import type {
  AdminBookingDetail,
  AdminBookingItem,
  AdminBookingsResponse,
  AdminCalendar,
  AdminCalendarResponse,
} from "./types";
import { booking as staffBooking, court as staffCourt } from "@/features/staff-schedule/fixtures";

// Dữ liệu mẫu cho test /admin/bookings, /admin/calendar: hôm nay Thứ Hai 23/11/2026 09:00 VN; đơn
// #123 18:00 – 19:30 Thứ Bảy 28/11/2026 của "Nguyễn Văn An", buổi 3/8 của chuỗi #12 (requirements).

export const SERVER_TIME = "2026-11-23T02:00:00.000Z"; // 09:00 VN Thứ Hai

export const item = (overrides: Partial<AdminBookingItem> = {}): AdminBookingItem => ({
  id: 123,
  date: "2026-11-28",
  startAt: "2026-11-28T11:00:00.000Z",
  endAt: "2026-11-28T12:30:00.000Z",
  startTime: "18:00",
  endTime: "19:30",
  status: "CONFIRMED",
  totalPrice: "450000",
  createdAt: "2026-11-20T03:15:00.000Z",
  venue: { id: 2, slug: "cum-abc", name: "Cụm ABC", isActive: true },
  court: { id: 5, name: "Sân 1", isActive: true },
  sport: { id: 2, name: "Pickleball" },
  customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
  recurring: { id: 12, index: 3, weeks: 8 },
  ...overrides,
});

export const listResponse = (
  data: AdminBookingItem[] = [item()],
  meta: Partial<AdminBookingsResponse["meta"]> = {},
): AdminBookingsResponse => ({
  data,
  meta: {
    page: 1,
    pageSize: 20,
    total: data.length,
    totalPages: Math.max(1, Math.ceil(data.length / 20)),
    from: "2026-11-23",
    to: "2026-11-29",
    sort: "start_asc",
    customer: null,
    serverTime: SERVER_TIME,
    ...meta,
  },
});

export const detail = (overrides: Partial<AdminBookingDetail> = {}): AdminBookingDetail => ({
  ...item(),
  customer: {
    name: "Nguyễn Văn An",
    phone: "0901234567",
    email: "an@example.com",
    contactMasked: false,
  },
  checkedInAt: null,
  checkedInBy: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  cancelledByUser: null,
  cancellable: true,
  recurring: {
    id: 12,
    index: 3,
    weeks: 8,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    cancellableCount: 6,
    cancellableFrom: "2026-11-24",
    cancellableTo: "2026-12-29",
  },
  ...overrides,
});

export const detailResponse = (overrides: Partial<AdminBookingDetail> = {}) => ({
  data: detail(overrides),
  meta: { serverTime: SERVER_TIME },
});

export const calendar = (overrides: Partial<AdminCalendar> = {}): AdminCalendar => ({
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
  gridEnd: "23:00",
  summary: { total: 41, checkedIn: 12, totalAmount: "15300000" },
  courts: [
    staffCourt({
      bookings: [
        staffBooking({
          id: 201,
          startAt: "2026-11-23T11:00:00.000Z",
          endAt: "2026-11-23T12:30:00.000Z",
        }),
        staffBooking({
          id: 202,
          startAt: "2026-11-25T11:00:00.000Z",
          endAt: "2026-11-25T12:30:00.000Z",
          status: "CHECKED_IN",
        }),
      ],
    }),
    staffCourt({ id: 6, name: "Sân 2", isActive: false, bookings: [] }),
  ],
  ...overrides,
});

export const calendarResponse = (
  overrides: Partial<AdminCalendar> = {},
  serverTime = SERVER_TIME,
): AdminCalendarResponse => ({ data: calendar(overrides), meta: { serverTime } });
