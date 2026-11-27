import { SLOT_MINUTES } from "@/features/booking/constants";
import { vnMinuteOfDay as vnMinuteOfDate } from "@/features/browse/dates";
import { formatWeekdayDate, minutesToHhmm } from "@/lib/format";
import { hhmmToMinutes } from "@/lib/validation/pricing";
import type { BookingStatus, StaffBooking, StaffVenue } from "./types";

// Hàm thuần của lịch sân nhân viên (design staff-schedule 4.2, 4.5). Không đọc đồng hồ máy: "bây giờ"
// luôn là giờ máy chủ (ms) truyền vào; giờ trong ngày lấy từ chuỗi "HH:mm" giờ VN của API, không đổi
// múi giờ ở trình duyệt.

export { SLOT_MINUTES };

/** Chiều cao một ô 30 phút (px) – đơn ngắn nhất 60 phút = 96px ≥ 44px (BR-13). */
export const SLOT_HEIGHT_PX = 48;

/** Phút trong ngày theo giờ VN của một thời điểm (ms): 10:45Z → 1065 (17:45), mọi TZ máy. */
export const vnMinuteOfDay = (ms: number): number => vnMinuteOfDate(new Date(ms));

/** Các ô 30 phút từ `gridStart` tới trước `gridEnd`: ("06:00", "23:00") → "06:00" … "22:30". */
export function buildSlots(gridStart: string, gridEnd: string): string[] {
  const start = hhmmToMinutes(gridStart);
  const end = hhmmToMinutes(gridEnd);
  const slots: string[] = [];
  for (let m = start; m < end; m += SLOT_MINUTES) slots.push(minutesToHhmm(m));
  return slots;
}

/**
 * Vị trí khối đơn trong lưới (dòng tính từ 1 = ô đầu): 18:00–19:30 với lưới từ 06:00 → { row: 25,
 * span: 3 } (`grid-row: 25 / span 3`). "24:00" là 1440 phút.
 */
export function blockRows(
  booking: Pick<StaffBooking, "startTime" | "endTime">,
  gridStart: string,
): { row: number; span: number } {
  const origin = hhmmToMinutes(gridStart);
  const start = hhmmToMinutes(booking.startTime);
  const end = hhmmToMinutes(booking.endTime);
  return {
    row: Math.floor((start - origin) / SLOT_MINUTES) + 1,
    span: Math.max(1, Math.ceil((end - start) / SLOT_MINUTES)),
  };
}

/** Ô nằm ngoài giờ mở cửa hiện tại của cụm (lưới mở rộng cho đủ đơn, Q9): tô xám. */
export function isOutsideOpening(slot: string, openTime: string, closeTime: string): boolean {
  const m = hhmmToMinutes(slot);
  return m < hhmmToMinutes(openTime) || m >= hhmmToMinutes(closeTime);
}

/**
 * Vạch giờ hiện tại: số phút tính từ đầu lưới, hoặc null khi giờ hiện tại nằm ngoài lưới (không vẽ,
 * Q-QA-03) / chưa có giờ máy chủ.
 */
export function nowOffsetMinutes(
  gridStart: string,
  gridEnd: string,
  serverNowMs: number | null,
): number | null {
  if (serverNowMs === null) return null;
  const now = vnMinuteOfDay(serverNowMs);
  const start = hhmmToMinutes(gridStart);
  const end = hhmmToMinutes(gridEnd);
  if (now < start || now >= end) return null;
  return now - start;
}

/** Chỗ tự cuộn dọc lần đầu (Q-QA-03): giờ hiện tại, hoặc ô đầu (trước giờ mở) / ô cuối (sau giờ đóng). */
export function initialScrollTarget(
  gridStart: string,
  gridEnd: string,
  serverNowMs: number | null,
): "start" | "end" | { minutes: number } {
  if (serverNowMs === null) return "start";
  const offset = nowOffsetMinutes(gridStart, gridEnd, serverNowMs);
  if (offset !== null) return { minutes: offset };
  return vnMinuteOfDay(serverNowMs) < hhmmToMinutes(gridStart) ? "start" : "end";
}

// --- Check-in (BR-05) ---------------------------------------------------------------------------

/**
 * Nút check-in theo giờ máy chủ (chỉ là gợi ý; máy chủ quyết định khi POST):
 * OPEN (bật) · TOO_EARLY (mờ, "Mở check-in lúc …") · ENDED · PENDING · CHECKED_IN · CANCELLED (ẩn).
 * Biên giống classifyCheckInFailure của API: opensAt ≤ now < closesAt, so tới mili giây.
 */
export type CheckInState = "OPEN" | "TOO_EARLY" | "ENDED" | "PENDING" | "CHECKED_IN" | "CANCELLED";

export function checkInState(
  booking: Pick<StaffBooking, "status" | "checkIn">,
  serverNowMs: number,
): CheckInState {
  if (booking.status !== "CONFIRMED") return booking.status;
  if (serverNowMs < Date.parse(booking.checkIn.opensAt)) return "TOO_EARLY";
  if (serverNowMs >= Date.parse(booking.checkIn.closesAt)) return "ENDED";
  return "OPEN";
}

// --- Chữ hiển thị -------------------------------------------------------------------------------

const ARIA_STATUS: Readonly<Record<BookingStatus, string>> = {
  PENDING: "chờ xác nhận",
  CONFIRMED: "đã xác nhận",
  CHECKED_IN: "đã nhận sân",
  CANCELLED: "đã huỷ",
};

/**
 * "Sân 1, 18:00 – 19:30, Nguyễn Văn An, đã xác nhận, định kỳ buổi 3 trên 8" (BR-13). `checkInOpen`
 * (đang trong cửa sổ check-in, wave5 4.2) thêm ", đến giờ check-in" ở cuối.
 */
export function bookingAriaLabel(
  courtName: string,
  booking: Pick<StaffBooking, "startTime" | "endTime" | "customer" | "status" | "recurring">,
  checkInOpen = false,
): string {
  const parts = [
    courtName,
    `${booking.startTime} – ${booking.endTime}`,
    booking.customer.name,
    ARIA_STATUS[booking.status],
  ];
  if (booking.recurring) {
    parts.push(`định kỳ buổi ${booking.recurring.index} trên ${booking.recurring.weeks}`);
  }
  if (checkInOpen) parts.push("đến giờ check-in");
  return parts.join(", ");
}

/** "12 đơn · Đã nhận sân 5/12"; 0 đơn → null (ẩn tóm tắt, Q-QA-02). */
export function summaryText(summary: { total: number; checkedIn: number }): string | null {
  if (summary.total <= 0) return null;
  return `${summary.total} đơn · Đã nhận sân ${summary.checkedIn}/${summary.total}`;
}

// --- Chọn cụm (US-02, Q15) ----------------------------------------------------------------------

export type VenuePick = {
  /** Cụm đang xem; null khi chưa được gán cụm nào (AC-02.3). */
  venue: StaffVenue | null;
  /** `?venue` có giá trị nhưng không thuộc danh sách → về mặc định + báo (AC-02.2, Q-QA-01). */
  denied: boolean;
};

/**
 * Cụm hiện tại = `?venue` nếu có trong danh sách (đã sắp A→Z), ngược lại cụm đầu. Nhiều giá trị
 * (`?venue=a&venue=b`) → lấy giá trị đầu.
 */
export function pickVenue(
  venues: readonly StaffVenue[],
  param: string | readonly string[] | null | undefined,
): VenuePick {
  const value = typeof param === "string" ? param : param?.[0];
  if (venues.length === 0) return { venue: null, denied: false };
  if (!value) return { venue: venues[0], denied: false };
  const found = venues.find((v) => v.slug === value);
  return found ? { venue: found, denied: false } : { venue: venues[0], denied: true };
}

/** URL của trang theo cụm: "/staff?venue=<slug>". */
export const staffHref = (slug: string): string => `/staff?venue=${encodeURIComponent(slug)}`;

// --- Tiêu đề trang ----------------------------------------------------------------------------
// Đặt ở module thường (không "use client") để app/staff/page.tsx (Server Component) dùng làm
// metadata.title: hằng số import từ module client chỉ là client reference, không phải chuỗi.

export const PAGE_TITLE = "Lịch sân hôm nay";

/** "Lịch sân hôm nay – Thứ Năm, 19/11/2026" (ngày VN của máy chủ, không theo đồng hồ máy). */
export const pageHeading = (date: string | undefined): string =>
  date ? `${PAGE_TITLE} – ${formatWeekdayDate(date, ", ")}` : PAGE_TITLE;
