import { addDays, vnDateOf, vnMinuteOfDay } from "@/features/browse/dates";
import {
  formatBookingCode,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
  minutesToHhmm,
} from "@/lib/format";
import type {
  AdminCalendar,
  AdminCalendarBooking,
  AdminCalendarCourt,
  MoveSlot,
  MoveSlotStatus,
} from "./types";

// Hàm thuần của dời đơn (design admin-calendar-dnd 4.1, TC-128..130, TC-163). Không đọc đồng hồ máy:
// "bây giờ" truyền vào. Mọi ngày / giờ / tiền qua lib/format.ts; ngày là chuỗi "yyyy-MM-dd" theo
// lịch VN, nên kết quả giống nhau ở mọi múi giờ máy.

/** Dời được tới tối đa 84 ngày từ hôm nay (Q4, giống MOVE_WINDOW_DAYS của API). */
export const MOVE_WINDOW_DAYS = 84;
/** Nhãn của đơn đang ở khác chỗ ban đầu (BR-02): bảng tuần và lưới ngày dưới 1024px dùng chung. */
export const MOVED_LABEL = "Đã dời";
/** Mốc giờ bắt đầu khi dời (phút). */
export const MOVE_STEP_MINUTES = 30;

/**
 * Giờ bắt đầu mới (ISO UTC) khi giữ nguyên giờ VN của đơn và đổi sang ngày `date` ("yyyy-MM-dd"):
 * đơn 18:00 VN + "2026-12-10" → 2026-12-10T11:00:00.000Z. Dựng từ "+07:00" cố định.
 */
export function targetStartAt(booking: { startAt: string }, date: string): string {
  const minutes = vnMinuteOfDay(new Date(booking.startAt));
  return new Date(`${date}T${minutesToHhmm(minutes)}:00+07:00`).toISOString();
}

type DropBooking = { courtId: number; sportId: number; startAt: string };
type DropCourt = { id: number; sportId: number; isActive: boolean };

/**
 * Có thả được khối đơn vào ô (sân, ngày) không (AC-01.1, AC-01.4): cùng môn, sân đang hoạt động,
 * ngày trong [hôm nay, +84], giờ mới sau "bây giờ", và khác ô hiện tại. Chỉ là gợi ý giao diện;
 * máy chủ kiểm lại dưới khoá.
 */
export function canDropOn(args: {
  booking: DropBooking;
  court: DropCourt;
  date: string;
  now: number;
}): boolean {
  const { booking, court, date, now } = args;
  if (court.sportId !== booking.sportId || !court.isActive) return false;
  const today = vnDateOf(new Date(now));
  if (date < today || date > addDays(today, MOVE_WINDOW_DAYS)) return false;
  if (court.id === booking.courtId && date === vnDateOf(booking.startAt)) return false;
  return Date.parse(targetStartAt(booking, date)) > now;
}

const normalizeMoney = (value: string) => value.trim().replace(/\.0+$/, "");

/** Giá khác nhau không: so chuỗi Decimal nguyên ("300000" vs "300000.00" là bằng nhau), không so số thực. */
export const priceDiffers = (a: string, b: string): boolean =>
  normalizeMoney(a) !== normalizeMoney(b);

/** "Thứ Năm 10/12/2026 18:00 – 19:30" (giờ VN) – dùng cho toast và hộp xác nhận. */
export const whenText = (startAt: string, endAt: string): string =>
  `${formatWeekdayDate(vnDateOf(startAt))} ${formatTimeRange(startAt, endAt)}`;

/** "Đã dời đơn #000123 sang Sân 2, Thứ Năm 10/12/2026 18:00 – 19:30". */
export function moveToastText(args: {
  bookingId: number;
  courtName: string;
  startAt: string;
  endAt: string;
}): string {
  return `Đã dời đơn ${formatBookingCode(args.bookingId)} sang ${args.courtName}, ${whenText(args.startAt, args.endAt)}`;
}

export const undoToastText = (bookingId: number): string =>
  `Đã hoàn tác dời đơn ${formatBookingCode(bookingId)}`;

/** "Mới: Sân 2 · Thứ Năm 10/12/2026 · 19:00 – 20:30 · 330.000 ₫ (cũ 300.000 ₫)" (AC-02.2). */
export function moveSummaryText(args: {
  courtName: string;
  startAt: string;
  endAt: string;
  price: string;
  oldPrice: string;
}): string {
  const { courtName, startAt, endAt, price, oldPrice } = args;
  const base = `Mới: ${courtName} · ${formatWeekdayDate(vnDateOf(startAt))} · ${formatTimeRange(startAt, endAt)} · ${formatVnd(price)}`;
  return priceDiffers(price, oldPrice) ? `${base} (cũ ${formatVnd(oldPrice)})` : base;
}

/** "Giá: 300.000 ₫ → 360.000 ₫" (hộp xác nhận khi thả). */
export const priceChangeText = (oldPrice: string, price: string): string =>
  `Giá: ${formatVnd(oldPrice)} → ${formatVnd(price)}`;

/** Nhãn chữ của một giờ trong hộp "Dời đơn" (không chỉ dựa vào màu). */
export function slotLabel(slot: Pick<MoveSlot, "status" | "totalPrice">): string {
  const labels: Record<MoveSlotStatus, string> = {
    FREE: "Trống",
    BUSY: "Đã có đơn",
    PAST: "Đã qua",
    CURRENT: "Hiện tại",
  };
  // Thiếu giá: giờ trống nhưng không dời được tới đó (NO_PRICE_RULE)
  if (slot.status === "FREE" && slot.totalPrice === null) return "Chưa có giá";
  return labels[slot.status];
}

/** Chọn được trong hộp: giờ trống có giá, hoặc chỗ hiện tại (hiển thị nhưng chưa đổi gì). */
export const isSlotSelectable = (slot: Pick<MoveSlot, "status" | "totalPrice">): boolean =>
  slot.status === "CURRENT" || (slot.status === "FREE" && slot.totalPrice !== null);

// --- Kéo thả trên bảng tuần (design 4.2) ----------------------------------------------------------

export const draggableId = (bookingId: number): string => `booking:${bookingId}`;
export const cellId = (courtId: number, date: string): string => `cell:${courtId}:${date}`;

/** "booking:123" → 123; sai dạng → null. */
export function parseDraggableId(id: string | number): number | null {
  const match = /^booking:(\d+)$/.exec(String(id));
  return match ? Number(match[1]) : null;
}

/** "cell:6:2026-12-10" → { courtId: 6, date: "2026-12-10" }; sai dạng → null. */
export function parseCellId(id: string | number): { courtId: number; date: string } | null {
  const match = /^cell:(\d+):(\d{4}-\d{2}-\d{2})$/.exec(String(id));
  return match ? { courtId: Number(match[1]), date: match[2] } : null;
}

/** Tìm khối đơn và sân đang chứa nó trong lịch tuần. */
export function findBlock(
  calendar: AdminCalendar,
  bookingId: number,
): { court: AdminCalendarCourt; booking: AdminCalendarBooking } | null {
  for (const court of calendar.courts) {
    const booking = court.bookings.find((b) => b.id === bookingId);
    if (booking) return { court, booking };
  }
  return null;
}

/**
 * Cập nhật lạc quan (AC-01.2): chuyển khối đơn sang sân khác / ngày khác của lịch tuần. Giờ trong
 * ngày giữ nguyên nên `startTime` / `endTime` không đổi. Không sửa đối tượng cũ (để khôi phục).
 */
export function moveBlock(
  calendar: AdminCalendar,
  bookingId: number,
  target: { courtId: number; startAt: string; endAt: string },
): AdminCalendar {
  const found = findBlock(calendar, bookingId);
  if (!found) return calendar;
  const moved: AdminCalendarBooking = {
    ...found.booking,
    startAt: target.startAt,
    endAt: target.endAt,
  };
  return {
    ...calendar,
    courts: calendar.courts.map((court) => {
      const without = court.bookings.filter((b) => b.id !== bookingId);
      if (court.id !== target.courtId) {
        return without.length === court.bookings.length ? court : { ...court, bookings: without };
      }
      return {
        ...court,
        bookings: [...without, moved].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)),
      };
    }),
  };
}
