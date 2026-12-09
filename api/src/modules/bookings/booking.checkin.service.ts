import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, BookingStatusEventKind, type Role } from "../../generated/prisma/enums";
import { logger } from "../../lib/logger";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { bookingNotFound } from "./booking.errors";
import { classifyCheckInFailure, latestCheckInStart } from "./booking.checkin.rules";

// Check-in (design staff-schedule 2.4, ADR-0009, ADR-0011; ux-power 2.6, ADR-0022).
//
// 1. Quyền theo cụm bằng câu ĐỌC THƯỜNG (consistent read, không khoá) ngay trước phần ghi. Điều kiện
//    `courtScope` do module staff dựng (bookings không import staff); ADMIN truyền {}.
// 2. Từ bước 23 (hoàn tác check-in) phần ghi là MỘT TRANSACTION NGẮN chỉ khoá dòng đơn:
//      SELECT id FROM bookings WHERE id=? FOR UPDATE
//      UPDATE bookings SET status='CHECKED_IN', checked_in_at=?, checked_in_by_id=?, updated_at=?
//      WHERE id=? AND court_id=? AND status='CONFIRMED' AND start_at<=now+30' AND end_at>now
//      INSERT booking_status_events (kind=CHECK_IN, CONFIRMED → CHECKED_IN, actor, created_at=now)
//    KHÔNG JOIN / subquery courts / staff_venues: ở REPEATABLE READ InnoDB sẽ đọc các bảng đó bằng
//    khoá S next-key – đảo thứ tự khoá courts → users → bookings, check-in phải chờ đặt sân / bảng
//    giá đang giữ khoá sân, và chặn Quản lý gỡ nhân viên. Đúng vì bookings.court_id không đổi và
//    sân con không chuyển cụm; khe vài ms giữa hai bước được chấp nhận (TL-2 staff-schedule).
//    Vẫn chỉ giữ MỘT khoá X dòng bookings (INSERT lịch sử xin khoá S đúng dòng đó); checked_in_by_id
//    và actor_id không phải khoá ngoại nên không lấy khoá S trên users; status không thuộc index
//    của khoá ngoại court_id nên không chạm courts. Chờ khoá > 5 s → 1205 → 503 SERVER_BUSY.
// 3. 0 dòng → phân loại trên dòng ĐÃ KHOÁ (thấy trạng thái mới nhất) → classifyCheckInFailure; lỗi
//    → rollback, không ghi lịch sử.
//
// KHÔNG lọc isActive của sân / cụm: đơn ở sân / cụm ngừng vẫn check-in được (BR-10, Q10).

export type CheckInInput = {
  bookingId: number;
  // Người check-in: luôn là req.user (không nhận từ body); role ghi vào lịch sử (ADR-0022)
  actor: { userId: number; role: Role };
  // Điều kiện quyền cho câu đọc bước 1 (STAFF: sân thuộc cụm được gán; ADMIN: {})
  courtScope: Prisma.BookingWhereInput;
  now?: Date;
};

export type CheckInResult = { eventId: number; createdAt: Date };

export const checkInBooking = async ({
  bookingId,
  actor,
  courtScope,
  now = new Date(),
}: CheckInInput): Promise<CheckInResult> => {
  // 1 – đơn không tồn tại = đơn ở cụm không được gán → cùng 404 (BR-01, TL-1)
  const scoped = await prisma.booking.findFirst({
    where: { ...courtScope, id: bookingId },
    select: { courtId: true },
  });
  if (!scoped) throw bookingNotFound();

  // 2 – giao dịch ngắn: khoá dòng đơn, ghi có điều kiện, ghi lịch sử
  return withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
        const { count } = await tx.booking.updateMany({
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
        if (count !== 1) {
          // 3 – phân loại theo BR-08; không trả dữ liệu đơn trong lỗi
          const current = await tx.booking.findUnique({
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
        }
        const event = await tx.bookingStatusEvent.create({
          data: {
            bookingId,
            kind: BookingStatusEventKind.CHECK_IN,
            actorId: actor.userId,
            actorRole: actor.role,
            fromStatus: BookingStatus.CONFIRMED,
            toStatus: BookingStatus.CHECKED_IN,
            createdAt: now,
          },
          select: { id: true, createdAt: true },
        });
        return { eventId: event.id, createdAt: event.createdAt };
      }, LOCKING_TX_OPTIONS),
    { label: "booking.checkIn" },
  );
};
