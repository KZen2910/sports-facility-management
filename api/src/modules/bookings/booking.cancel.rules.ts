import { BookingStatus } from "../../generated/prisma/enums";
import { type AppError, conflict, unprocessable } from "../../lib/errors";
import { BOOKING_NOT_FOUND_MESSAGE, bookingNotFound } from "./booking.errors";

// Quy tắc huỷ đơn (design my-account 2.2, 2.3; BR-06, BR-07). Hàm thuần, không cần DB: danh sách
// "Đơn của tôi" (cancellable, cancelDeadline) và lệnh huỷ dùng CHUNG một quy tắc, để giao diện và
// máy chủ không bao giờ lệch nhau.
//
// Biên 24 giờ so tới MILI GIÂY [Q-QA-01]: huỷ được khi now ≤ startAt − 24 giờ. Đơn 18:00 →
// 17:59:59.999 và 18:00:00.000 hôm trước huỷ được, 18:00:00.001 thì không. Câu UPDATE của
// booking.cancel.service.ts dùng cùng phép so (start_at >= now + 24h, cột DATETIME(3)).

export const CANCEL_NOTICE_HOURS = 24;
export const CANCEL_NOTICE_MS = CANCEL_NOTICE_HOURS * 60 * 60_000;

// Chỉ đơn còn chờ / đã xác nhận mới huỷ được; CHECKED_IN, CANCELLED thì không (BR-07)
export const CANCELLABLE_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
];

type CancelState = { status: BookingStatus; startAt: Date };

// Hạn huỷ = giờ bắt đầu − 24 giờ (mốc tuyệt đối, không phụ thuộc múi giờ máy chạy)
export const cancelDeadlineOf = (startAt: Date): Date =>
  new Date(startAt.getTime() - CANCEL_NOTICE_MS);

// Mốc nhỏ nhất của startAt để đơn còn huỷ được ở thời điểm `now` (điều kiện của câu UPDATE)
export const earliestCancellableStart = (now: Date): Date =>
  new Date(now.getTime() + CANCEL_NOTICE_MS);

export type CancelPolicy = { cancellable: boolean; cancelDeadline: Date | null };

// cancelDeadline: null khi đơn đã huỷ; còn lại luôn là startAt − 24 giờ (kể cả CHECKED_IN, đơn đã qua)
export const cancelPolicy = (booking: CancelState, now: Date): CancelPolicy => {
  if (booking.status === BookingStatus.CANCELLED) {
    return { cancellable: false, cancelDeadline: null };
  }
  const cancelDeadline = cancelDeadlineOf(booking.startAt);
  const cancellable =
    CANCELLABLE_STATUSES.includes(booking.status) && now.getTime() <= cancelDeadline.getTime();
  return { cancellable, cancelDeadline };
};

// Quản lý huỷ hộ (admin-bookings BR-05, Q1, Q3): đơn PENDING / CONFIRMED và CHƯA bắt đầu
// (now < startAt, so tới mili giây). KHÔNG áp 24 giờ của khách. Cùng điều kiện với câu UPDATE của
// cancelBookingAsAdmin (start_at > now) để nút "Huỷ đơn" và máy chủ không lệch nhau.
export const adminCancelPolicy = (booking: CancelState, now: Date): boolean =>
  CANCELLABLE_STATUSES.includes(booking.status) && booking.startAt.getTime() > now.getTime();

// --- Lỗi huỷ (bảng mã lỗi design 2.3) -----------------------------------------------------------

export const CANCEL_MESSAGES = {
  notFound: BOOKING_NOT_FOUND_MESSAGE,
  alreadyCancelled: "Đơn này đã được huỷ trước đó",
  notCancellable: "Đơn này không thể huỷ",
  deadlinePassed: "Chỉ huỷ được trước giờ chơi 24 giờ",
} as const;

export const bookingAlreadyCancelled = () =>
  conflict("BOOKING_ALREADY_CANCELLED", CANCEL_MESSAGES.alreadyCancelled);
export const bookingNotCancellable = () =>
  unprocessable("BOOKING_NOT_CANCELLABLE", CANCEL_MESSAGES.notCancellable);
export const cancelDeadlinePassed = () =>
  unprocessable("CANCEL_DEADLINE_PASSED", CANCEL_MESSAGES.deadlinePassed);

// Câu UPDATE có điều kiện khớp 0 dòng → phân loại lý do theo ĐÚNG thứ tự BR-07:
//   không có dòng (id, userId) – gồm cả đơn của người khác [Q8]  → 404 NOT_FOUND
//   CANCELLED                                                     → 409 BOOKING_ALREADY_CANCELLED
//   CHECKED_IN hoặc đã bắt đầu (startAt ≤ now)                    → 422 BOOKING_NOT_CANCELLABLE
//   startAt < now + noticeMs                                       → 422 CANCEL_DEADLINE_PASSED
// `noticeMs`: khách 24 giờ (mặc định); Quản lý huỷ hộ truyền 0 (admin-bookings 2.2) → nhánh
// CANCEL_DEADLINE_PASSED không bao giờ xảy ra (startAt > now đã qua nhánh trên).
// Không rơi vào nhánh nào (không thể xảy ra: trạng thái chỉ đi một chiều, `now` cố định trong
// request) → 409 BOOKING_ALREADY_CANCELLED kèm cờ `unclassified` để service ghi cảnh báo. Hàm thuần:
// không log, không đọc DB.
export type CancelFailure = { error: AppError; unclassified: boolean };

export const classifyCancelFailure = (
  row: CancelState | null,
  now: Date,
  noticeMs: number = CANCEL_NOTICE_MS,
): CancelFailure => {
  const known = (error: AppError): CancelFailure => ({ error, unclassified: false });
  if (!row) return known(bookingNotFound());
  if (row.status === BookingStatus.CANCELLED) return known(bookingAlreadyCancelled());
  if (row.status === BookingStatus.CHECKED_IN || row.startAt.getTime() <= now.getTime()) {
    return known(bookingNotCancellable());
  }
  if (row.startAt.getTime() < now.getTime() + noticeMs) {
    return known(cancelDeadlinePassed());
  }
  return { error: bookingAlreadyCancelled(), unclassified: true };
};
