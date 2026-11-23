import { addDays, dayOfWeekOf, vnDateOf } from "@/features/browse/dates";
import type { StaffSchedule } from "@/features/staff-schedule/types";
import { formatDayMonthString } from "@/lib/format";
import { isAdminDate, isPositiveIntString } from "@/lib/validation/admin-bookings";
import type { AdminCalendar } from "./types";

// Hàm thuần của /admin/calendar (design 4.2). Không đọc đồng hồ máy: "hôm nay" là ngày VN của giờ
// máy chủ truyền vào; mọi phép tính ngày là chuỗi "yyyy-MM-dd" theo lịch VN (Date.UTC), nên kết quả
// giống nhau ở mọi TZ máy (TC-102).

export const CALENDAR_PATH = "/admin/calendar";

/** Thứ Hai VN của tuần chứa `date` [Q13]: Thứ Hai → chính nó, Chủ Nhật → lùi 6 ngày. */
export const weekStartOf = (date: string): string => addDays(date, -((dayOfWeekOf(date) + 6) % 7));

/** 7 ngày Thứ Hai → Chủ Nhật. */
export const weekDays = (weekStart: string): string[] =>
  Array.from({ length: 7 }, (_, k) => addDays(weekStart, k));

/** `?week` hợp lệ → Thứ Hai của tuần đó; thiếu / sai / ngoài 2000–2099 → tuần chứa `today` [Q15]. */
export const pickWeek = (param: string | null | undefined, today: string): string =>
  weekStartOf(param && isAdminDate(param) ? param : today);

/**
 * Ngày đang xem trên điện thoại [Q14]: `?day` thuộc tuần → giữ; ngược lại hôm nay nếu thuộc tuần,
 * không thì Thứ Hai.
 */
export function pickDay(
  weekStart: string,
  param: string | null | undefined,
  today: string | null,
): string {
  const days = weekDays(weekStart);
  if (param && days.includes(param)) return param;
  if (today && days.includes(today)) return today;
  return weekStart;
}

/**
 * Cụm đang xem [Q12]: `?venueId` đúng dạng → giữ (kể cả cụm ngừng / không có trong danh sách; API
 * trả 404 thì trang tự về cụm mặc định); sai / không có → cụm đầu danh sách (A→Z). Danh sách rỗng → null.
 */
export function pickVenueId(
  venues: readonly { id: number }[],
  param: string | null | undefined,
): number | null {
  if (venues.length === 0) return null;
  if (param && isPositiveIntString(param)) return Number(param);
  return venues[0].id;
}

/**
 * Lịch một ngày cho ScheduleGrid của /staff (dùng lại nguyên): chỉ đơn có ngày VN của `startAt` là
 * `day`; giữ `gridStart` / `gridEnd` của cả tuần để đổi ngày lưới không nhảy.
 */
export function toDaySchedule(calendar: AdminCalendar, day: string): StaffSchedule {
  const courts = calendar.courts.map((court) => ({
    ...court,
    bookings: court.bookings.filter((b) => vnDateOf(b.startAt) === day),
  }));
  const bookings = courts.flatMap((c) => c.bookings);
  return {
    date: day,
    venue: calendar.venue,
    slotMinutes: calendar.slotMinutes,
    gridStart: calendar.gridStart,
    gridEnd: calendar.gridEnd,
    summary: {
      total: bookings.length,
      checkedIn: bookings.filter((b) => b.status === "CHECKED_IN").length,
    },
    courts,
  };
}

const SHORT_DAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Nhãn cột / nút ngày: "2026-11-23" → "T2 23/11". */
export const dayColumnLabel = (date: string): string =>
  `${SHORT_DAY[dayOfWeekOf(date)]} ${formatDayMonthString(date)}`;

/** Đường dẫn lịch: "/admin/calendar?venueId=2&week=2026-11-23[&day=…][&bookingId=…]". */
export function calendarHref(params: {
  venueId: number | null;
  week: string | null;
  day?: string | null;
  bookingId?: number | string | null;
}): string {
  const search = new URLSearchParams();
  if (params.venueId !== null) search.set("venueId", String(params.venueId));
  if (params.week) search.set("week", params.week);
  if (params.day) search.set("day", params.day);
  if (params.bookingId !== undefined && params.bookingId !== null) {
    search.set("bookingId", String(params.bookingId));
  }
  const query = search.toString();
  return query ? `${CALENDAR_PATH}?${query}` : CALENDAR_PATH;
}
