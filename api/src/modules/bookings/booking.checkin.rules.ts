import { BookingStatus } from "../../generated/prisma/enums";
import { AppError, conflict, unprocessable } from "../../lib/errors";
import { MINUTE_MS } from "../../utils/time";
import { bookingNotFound } from "./booking.cancel.rules";

// Quy tắc check-in (design staff-schedule 2.2, 2.4; BR-05, BR-08). Hàm thuần, không cần DB: lịch
// nhân viên (checkIn.opensAt / closesAt) và câu UPDATE của check-in dùng CHUNG một quy tắc.
//
// Cửa sổ check-in: startAt − 30 phút ≤ now < endAt, so tới MILI GIÂY [Q2]. Câu UPDATE viết cùng
// phép so dưới dạng cột: start_at <= now + 30' AND end_at > now (cột DATETIME(3)).

export const CHECK_IN_OPENS_BEFORE_MINUTES = 30;
const OPENS_BEFORE_MS = CHECK_IN_OPENS_BEFORE_MINUTES * MINUTE_MS;

export type CheckInWindow = { opensAt: Date; closesAt: Date };

export const checkInWindow = (startAt: Date, endAt: Date): CheckInWindow => ({
  opensAt: new Date(startAt.getTime() - OPENS_BEFORE_MS),
  closesAt: endAt,
});

// Mốc lớn nhất của startAt để đơn đã mở check-in ở thời điểm `now` (cận của câu UPDATE)
export const latestCheckInStart = (now: Date): Date => new Date(now.getTime() + OPENS_BEFORE_MS);

// --- Lỗi check-in (bảng mã lỗi design 2.4) -------------------------------------------------------

export const CHECK_IN_MESSAGES = {
  alreadyCheckedIn: "Đơn này đã được check-in",
  alreadyCancelled: "Đơn này đã bị huỷ",
  notCheckinable: "Đơn này chưa thể check-in",
  tooEarly: "Chưa tới giờ check-in",
  tooLate: "Đơn đã kết thúc, không thể check-in",
} as const;

export const bookingAlreadyCheckedIn = () =>
  conflict("BOOKING_ALREADY_CHECKED_IN", CHECK_IN_MESSAGES.alreadyCheckedIn);
// Cùng mã với huỷ đơn (dùng lại), câu riêng của check-in (design 2.4 #4)
export const checkInBookingCancelled = () =>
  conflict("BOOKING_ALREADY_CANCELLED", CHECK_IN_MESSAGES.alreadyCancelled);
export const bookingNotCheckinable = () =>
  unprocessable("BOOKING_NOT_CHECKINABLE", CHECK_IN_MESSAGES.notCheckinable);
// details.opensAt (ISO) để web ghép "Chỉ check-in được từ HH:mm"
export const checkInTooEarly = (opensAt: Date) =>
  new AppError(422, "CHECK_IN_TOO_EARLY", CHECK_IN_MESSAGES.tooEarly, {
    opensAt: opensAt.toISOString(),
  });
export const checkInTooLate = () => unprocessable("CHECK_IN_TOO_LATE", CHECK_IN_MESSAGES.tooLate);

type CheckInState = { status: BookingStatus; startAt: Date; endAt: Date };

export type CheckInFailure = { error: AppError; unclassified: boolean };

// Câu UPDATE có điều kiện khớp 0 dòng → phân loại lý do theo ĐÚNG thứ tự BR-08 (trạng thái trước
// thời gian):
//   không có dòng                         → 404 NOT_FOUND (dùng lại lỗi của huỷ đơn, TL-1)
//   CHECKED_IN                            → 409 BOOKING_ALREADY_CHECKED_IN
//   CANCELLED                             → 409 BOOKING_ALREADY_CANCELLED
//   PENDING                               → 422 BOOKING_NOT_CHECKINABLE [Q5]
//   now < startAt − 30'                   → 422 CHECK_IN_TOO_EARLY (details.opensAt)
//   now ≥ endAt                           → 422 CHECK_IN_TOO_LATE
// Không rơi vào nhánh nào (CONFIRMED trong cửa sổ – không thể xảy ra vì `now` cố định trong request)
// → 409 BOOKING_ALREADY_CHECKED_IN kèm cờ `unclassified` để service ghi cảnh báo. Hàm thuần.
export const classifyCheckInFailure = (row: CheckInState | null, now: Date): CheckInFailure => {
  const known = (error: AppError): CheckInFailure => ({ error, unclassified: false });
  if (!row) return known(bookingNotFound());
  if (row.status === BookingStatus.CHECKED_IN) return known(bookingAlreadyCheckedIn());
  if (row.status === BookingStatus.CANCELLED) return known(checkInBookingCancelled());
  if (row.status === BookingStatus.PENDING) return known(bookingNotCheckinable());
  const { opensAt, closesAt } = checkInWindow(row.startAt, row.endAt);
  if (now.getTime() < opensAt.getTime()) return known(checkInTooEarly(opensAt));
  if (now.getTime() >= closesAt.getTime()) return known(checkInTooLate());
  return { error: bookingAlreadyCheckedIn(), unclassified: true };
};
