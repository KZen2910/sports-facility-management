import { env } from "../../config/env";
import { BookingStatus } from "../../generated/prisma/enums";
import { AppError, conflict, unprocessable } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import { vietnamDateString } from "../../utils/time";
import { bookingNotFound } from "../bookings/booking.errors";
import { type StaffActor, bookingScopeWhere } from "../staff/staff.scope";
import {
  type StaffBookingItem,
  checkerIdsOf,
  staffBookingSelect,
  todayRange,
  toStaffBookingItem,
} from "../staff/staff.view";
import { expSecondsOf, signCheckInCode, verifyCheckInCode } from "./checkInCode";

// Mã QR check-in (design ui-polish wave6 1.2–1.3, ADR-0015). Không ghi DB. KHÔNG log mã / chữ ký.

// Mã cho một đơn: ký bằng bí mật của môi trường. Dùng cho API của khách và email xác nhận.
export const checkInCodeFor = (bookingId: number, endAt: Date): string =>
  signCheckInCode(bookingId, expSecondsOf(endAt), env.CHECKIN_QR_SECRET);

export const CHECK_IN_CODE_UNAVAILABLE_MESSAGE =
  "Đơn này không còn dùng được mã check-in (đã huỷ, đã check-in hoặc đã kết thúc)";
export const INVALID_CHECK_IN_CODE_MESSAGE = "Mã check-in không hợp lệ";
export const CHECK_IN_CODE_EXPIRED_MESSAGE = "Mã check-in đã hết hạn";

export const checkInCodeUnavailable = () =>
  conflict("CHECK_IN_CODE_UNAVAILABLE", CHECK_IN_CODE_UNAVAILABLE_MESSAGE);
export const invalidCheckInCode = () =>
  new AppError(400, "INVALID_CHECK_IN_CODE", INVALID_CHECK_IN_CODE_MESSAGE);
export const checkInCodeExpired = () =>
  unprocessable("CHECK_IN_CODE_EXPIRED", CHECK_IN_CODE_EXPIRED_MESSAGE);
export const CHECK_IN_CODE_NOT_TODAY_MESSAGE =
  "Mã này của đơn ngày khác, chỉ xác minh được vào đúng ngày chơi";
// details.date (YYYY-MM-DD giờ VN) để web ghi "Đơn ngày dd/MM/yyyy"
export const checkInCodeNotToday = (date: string) =>
  new AppError(422, "CHECK_IN_CODE_NOT_TODAY", CHECK_IN_CODE_NOT_TODAY_MESSAGE, { date });

export type MyCheckInCode = { code: string; expiresAt: string };

// GET /api/me/bookings/:id/check-in-code. Quyền chủ đơn kiểm ở đây (userId trong câu đọc): đơn của
// người khác và đơn không có cho cùng 404 (không lộ đơn tồn tại).
export const getMyCheckInCode = async (
  userId: number,
  bookingId: number,
  now: Date = new Date(),
): Promise<{ data: MyCheckInCode }> => {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: { id: true, status: true, endAt: true },
  });
  if (!booking) throw bookingNotFound();
  if (booking.status !== BookingStatus.CONFIRMED || booking.endAt.getTime() <= now.getTime()) {
    throw checkInCodeUnavailable();
  }
  return {
    data: {
      code: checkInCodeFor(booking.id, booking.endAt),
      expiresAt: booking.endAt.toISOString(),
    },
  };
};

export type VerifiedBooking = StaffBookingItem & {
  court: { id: number; name: string };
  venue: { slug: string; name: string };
};

// POST /api/staff/check-in-codes/verify. Thứ tự lỗi: định dạng / chữ ký (400) → hết hạn (422) →
// đơn trong phạm vi cụm (404, ADR-0011) → đơn không phải hôm nay (422 CHECK_IN_CODE_NOT_TODAY, chủ
// dự án chọn 2026-11-28 theo review bảo mật T4: nhân viên chỉ xem được đơn hôm nay như lịch sân).
// Chỉ đọc; check-in vẫn qua endpoint check-in (ADR-0009).
export const verifyCodeForStaff = async (
  actor: StaffActor,
  code: string,
  now: Date = new Date(),
): Promise<{ data: VerifiedBooking; meta: { serverTime: string } }> => {
  const result = verifyCheckInCode(code, env.CHECKIN_QR_SECRET, now);
  if (!result.ok) {
    logger.info(`[check-in-code] verify result=${result.reason.toLowerCase()}`);
    throw result.reason === "EXPIRED" ? checkInCodeExpired() : invalidCheckInCode();
  }
  const row = await prisma.booking.findFirst({
    where: { ...bookingScopeWhere(actor), id: result.bookingId },
    select: {
      ...staffBookingSelect,
      court: { select: { id: true, name: true, venue: { select: { slug: true, name: true } } } },
    },
  });
  if (!row) throw bookingNotFound();
  const today = todayRange(now);
  if (row.startAt < today.from || row.startAt >= today.to) {
    logger.info(`[check-in-code] verify result=not_today bookingId=${row.id}`);
    throw checkInCodeNotToday(vietnamDateString(row.startAt));
  }
  const [names, viewer] = await Promise.all([
    loadUserNames(checkerIdsOf([row])),
    loadDemoViewer(actor.userId),
  ]);
  logger.info(`[check-in-code] verify result=ok bookingId=${row.id}`);
  const { court, ...rest } = row;
  return {
    data: {
      ...toStaffBookingItem(rest, names, viewer),
      court: { id: court.id, name: court.name },
      venue: { slug: court.venue.slug, name: court.venue.name },
    },
    meta: { serverTime: now.toISOString() },
  };
};
