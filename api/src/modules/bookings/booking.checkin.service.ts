import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { bookingNotFound } from "./booking.errors";
import { classifyCheckInFailure, latestCheckInStart } from "./booking.checkin.rules";

// Check-in (design staff-schedule 2.4, ADR-0009, ADR-0011). Đặt cạnh cancelBooking: cùng mẫu
// "một câu UPDATE có điều kiện, autocommit; 0 dòng → đọc lại để phân loại lỗi".
//
// 1. Quyền theo cụm bằng câu ĐỌC THƯỜNG (consistent read, không khoá) ngay trước câu ghi. Điều kiện
//    `courtScope` do module staff dựng (bookings không import staff); ADMIN truyền {}.
// 2. MỘT câu UPDATE chỉ lọc cột của bookings, theo khoá chính:
//      UPDATE bookings SET status='CHECKED_IN', checked_in_at=?, checked_in_by_id=?, updated_at=?
//      WHERE id=? AND court_id=? AND status='CONFIRMED' AND start_at<=now+30' AND end_at>now
//    KHÔNG JOIN / subquery courts / staff_venues: ở REPEATABLE READ InnoDB sẽ đọc các bảng đó bằng
//    khoá S next-key – đảo thứ tự khoá courts → users → bookings, check-in phải chờ đặt sân / bảng
//    giá đang giữ khoá sân, và chặn Quản lý gỡ nhân viên. Đúng vì bookings.court_id không đổi và
//    sân con không chuyển cụm; khe vài ms giữa hai câu được chấp nhận (TL-2).
//    Check-in giữ đúng MỘT khoá X dòng bookings; checked_in_by_id không phải khoá ngoại nên không
//    lấy khoá S trên users; status không thuộc index của khoá ngoại court_id nên không chạm courts.
//    Không cần withDeadlockRetry; chờ khoá > 5 s → 1205 → 503 SERVER_BUSY (errorHandler).
// 3. 0 dòng → đọc lại SAU câu UPDATE (thấy trạng thái mới nhất) → classifyCheckInFailure.
//
// KHÔNG lọc isActive của sân / cụm: đơn ở sân / cụm ngừng vẫn check-in được (BR-10, Q10).

export type CheckInInput = {
  bookingId: number;
  // Người check-in: luôn là req.user (không nhận từ body)
  actor: { userId: number };
  // Điều kiện quyền cho câu đọc bước 1 (STAFF: sân thuộc cụm được gán; ADMIN: {})
  courtScope: Prisma.BookingWhereInput;
  now?: Date;
};

export const checkInBooking = async ({
  bookingId,
  actor,
  courtScope,
  now = new Date(),
}: CheckInInput): Promise<void> => {
  // 1 – đơn không tồn tại = đơn ở cụm không được gán → cùng 404 (BR-01, TL-1)
  const scoped = await prisma.booking.findFirst({
    where: { ...courtScope, id: bookingId },
    select: { courtId: true },
  });
  if (!scoped) throw bookingNotFound();

  // 2 – một câu ghi có điều kiện theo khoá chính
  const { count } = await prisma.booking.updateMany({
    where: {
      id: bookingId,
      courtId: scoped.courtId, // phòng thủ chiều sâu
      status: BookingStatus.CONFIRMED, // PENDING không check-in được [Q5]
      startAt: { lte: latestCheckInStart(now) }, // so tới mili giây
      endAt: { gt: now },
    },
    data: {
      status: BookingStatus.CHECKED_IN,
      checkedInAt: now,
      checkedInById: actor.userId,
    },
  });
  if (count === 1) return;

  // 3 – phân loại theo BR-08; không trả dữ liệu đơn trong lỗi
  const current = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { status: true, startAt: true, endAt: true },
  });
  const failure = classifyCheckInFailure(current, now);
  if (failure.unclassified) {
    // Chỉ mã đơn, không dữ liệu cá nhân
    logger.warn(
      `[booking.checkin] không phân loại được lý do check-in thất bại, bookingId=${bookingId}`,
    );
  }
  throw failure.error;
};
