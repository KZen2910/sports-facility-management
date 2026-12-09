import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus, BookingStatusEventKind, Role } from "../../generated/prisma/enums";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { AppError, sessionExpired } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isTrue } from "../../lib/rawSql";
import { withDeadlockRetry } from "../../lib/transaction";
import { publishSlots } from "../browse/slots.events";
import { assertActiveSeriesLimits } from "../recurring/recurring.service";
import { bookingNotFound } from "./booking.errors";
import { lockCourts } from "./booking.move.service";
import { findHoldingInRange } from "./booking.overlap";
import { UPCOMING_BOOKING_LIMIT } from "./booking.schema";
import { type MyBookingView, myBookingSelect, toMyBookingViews } from "./booking.mine.service";
import { limitReached } from "./booking.service";
import { canUndoStatusEvent, undoCancelConflict, undoNotAvailable } from "./booking.undo.rules";

// Lõi hoàn tác huỷ đơn (design ux-power 2.5, ADR-0022). Module admin-bookings / me chỉ gọi (như lõi
// huỷ nằm ở bookings). KHÔNG giữ gì trong bộ nhớ: mọi điều kiện đọc từ booking_status_events dưới khoá,
// nên đúng cả khi chạy nhiều tiến trình.
//
// Hoàn tác huỷ chạy NHƯ ĐẶT SÂN. Thứ tự khoá toàn hệ thống (không đổi, ADR-0001 / 0007 / 0009 / 0012):
//   courts (FOR UPDATE) → users (FOR UPDATE) → bookings (FOR UPDATE theo khoá chính)
// Câu đọc thường đầu tiên (snapshot) chỉ chạy SAU mọi khoá. KHÔNG kiểm sân / cụm đang hoạt động, giờ
// mở cửa, bảng giá (giống TL-3 bước 22): trả đơn về đúng trạng thái 30 giây trước, giá giữ nguyên.

export type UndoCancelActor = { kind: "ADMIN" | "CUSTOMER"; userId: number };

const ROLE_OF: Record<UndoCancelActor["kind"], Role> = {
  ADMIN: Role.ADMIN,
  CUSTOMER: Role.CUSTOMER,
};

// Dòng CANCEL của đơn (không phải loại khác, không phải của đơn khác) → 404; chỉ bookingId + eventId +
// kind. Kèm chủ đơn và sân để chọn khoá. Đọc thường, NGOÀI transaction (court_id không đổi với đơn đã
// huỷ; so lại dưới khoá).
export const loadCancelEventForUndo = async (bookingId: number, eventId: number) => {
  const event = await prisma.bookingStatusEvent.findFirst({
    where: { id: eventId, bookingId, kind: BookingStatusEventKind.CANCEL },
    select: {
      id: true,
      kind: true,
      actorId: true,
      actorRole: true,
      fromStatus: true,
      createdAt: true,
      booking: { select: { userId: true, courtId: true } },
    },
  });
  if (!event) throw bookingNotFound();
  return event;
};

export type CancelEventForUndo = Awaited<ReturnType<typeof loadCancelEventForUndo>>;

// Log kết quả lỗi: chỉ mã lỗi, mã đơn và mã sự kiện, KHÔNG tên, liên hệ, lý do, body (design 2.11)
const logFailure = async <T>(
  bookingId: number,
  eventId: number,
  run: () => Promise<T>,
): Promise<T> => {
  try {
    return await run();
  } catch (err) {
    const code = err instanceof AppError ? err.code : "ERROR";
    logger.info(`[booking.cancelUndo] result=${code} bookingId=${bookingId} eventId=${eventId}`);
    throw err;
  }
};

// Khoá khách (cùng câu với lockActiveCustomer của booking.service). Khách: ngừng / không còn → 401
// SESSION_EXPIRED (ADR-0012). Quản lý: cùng câu khoá để không chạy song song với "ngừng khách kèm
// huỷ" (people giữ users X rồi huỷ đơn); khách đã ngừng → 422 (TL-4).
const lockOwner = async (
  tx: Prisma.TransactionClient,
  ownerId: number,
  actor: UndoCancelActor,
): Promise<void> => {
  const rows = await tx.$queryRaw<{ id: number; isActive: unknown }[]>`
    SELECT id, is_active AS isActive FROM users WHERE id = ${ownerId} FOR UPDATE`;
  const row = rows[0];
  if (actor.kind === "CUSTOMER") {
    if (!row || !isTrue(row.isActive)) throw sessionExpired();
    return;
  }
  if (!row || !isTrue(row.isActive)) throw undoNotAvailable();
};

// Hạn mức của KHÁCH (BR-13); Quản lý không bị. Đơn lẻ: đếm đơn lẻ sắp tới như bước 8b của đặt sân.
// Buổi của chuỗi: chuỗi còn buổi giữ chỗ khác chưa kết thúc là chuỗi đang hoạt động → không đổi số
// chuỗi, bỏ qua; ngược lại kiểm 8b, 8c (không 8d).
const assertCustomerLimits = async (
  tx: Prisma.TransactionClient,
  booking: { userId: number; recurringId: number | null },
  venueId: number,
  now: Date,
): Promise<void> => {
  if (booking.recurringId === null) {
    const upcoming = await tx.booking.count({
      where: {
        userId: booking.userId,
        recurringId: null,
        status: { in: HOLDING_STATUSES },
        startAt: { gt: now },
      },
    });
    if (upcoming >= UPCOMING_BOOKING_LIMIT) throw limitReached();
    return;
  }
  const others = await tx.booking.count({
    where: {
      recurringId: booking.recurringId,
      status: { in: HOLDING_STATUSES },
      endAt: { gt: now },
    },
  });
  if (others > 0) return;
  await assertActiveSeriesLimits(tx, booking.userId, venueId, now);
};

export const undoCancel = async ({
  bookingId,
  event,
  actor,
  now = new Date(),
}: {
  bookingId: number;
  event: CancelEventForUndo;
  actor: UndoCancelActor;
  now?: Date;
}): Promise<void> => {
  const { userId: ownerId, courtId } = event.booking;

  await logFailure(bookingId, event.id, () =>
    withDeadlockRetry(
      () =>
        prisma.$transaction(async (tx) => {
          // Câu 1 – khoá sân (PHẢI là câu đầu tiên); câu 2 – khoá khách; câu 3 – khoá dòng đơn
          const courts = await lockCourts(tx, [courtId]);
          await lockOwner(tx, ownerId, actor);
          await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;

          // Câu đọc thường đầu tiên: snapshot SAU mọi khoá
          const latest = await tx.bookingStatusEvent.findFirst({
            where: { bookingId },
            orderBy: { id: "desc" },
            select: { id: true },
          });
          const current = await tx.booking.findUniqueOrThrow({
            where: { id: bookingId },
            select: {
              status: true,
              courtId: true,
              startAt: true,
              endAt: true,
              cancelledAt: true,
              checkedInById: true,
              checkedInAt: true,
              recurringId: true,
            },
          });
          const available = canUndoStatusEvent({
            event,
            latestId: latest?.id ?? null,
            actorId: actor.userId,
            actorRole: ROLE_OF[actor.kind],
            booking: current,
            courtId: courts.has(courtId) ? courtId : -1,
            now,
            expectedKind: "CANCEL",
          });
          if (!available) throw undoNotAvailable();

          // Khung giờ của đơn vừa huỷ đã có đơn chưa huỷ khác? (đơn này đang CANCELLED nên không tự trùng)
          const clashes = await findHoldingInRange(tx, courtId, current.startAt, current.endAt);
          if (clashes.length > 0) throw undoCancelConflict();

          if (actor.kind === "CUSTOMER") {
            const venueId = courts.get(courtId)?.venueId;
            if (venueId === undefined) throw undoNotAvailable();
            await assertCustomerLimits(
              tx,
              { userId: ownerId, recurringId: current.recurringId },
              venueId,
              now,
            );
          }

          // Về đúng trạng thái trước khi huỷ; giá, sân, giờ không đổi; lý do / người huỷ vẫn ở dòng CANCEL
          const { count } = await tx.booking.updateMany({
            where: { id: bookingId, status: BookingStatus.CANCELLED },
            data: {
              status: event.fromStatus,
              cancelledAt: null,
              cancelledBy: null,
              cancelReason: null,
              cancelledById: null,
            },
          });
          if (count !== 1) throw undoNotAvailable();
          await tx.bookingStatusEvent.create({
            data: {
              bookingId,
              kind: BookingStatusEventKind.UNCANCEL,
              actorId: actor.userId,
              actorRole: ROLE_OF[actor.kind],
              fromStatus: BookingStatus.CANCELLED,
              toStatus: event.fromStatus,
              createdAt: now,
            },
          });
        }, LOCKING_TX_OPTIONS),
      { label: "booking.cancelUndo" },
    ),
  );

  // SAU commit (ADR-0014): lưới giờ real-time (BR-15). Không email: hẹn email huỷ tự bỏ (2.8).
  publishSlots({ kind: "bookings", bookingIds: [bookingId] });
  logger.info(`[booking.cancelUndo] result=ok bookingId=${bookingId} eventId=${event.id}`);
};

// POST /api/me/bookings/:id/cancel/undo – khách hoàn tác huỷ đơn của CHÍNH MÌNH (US-05). Đơn / sự kiện
// của khách khác → 404 như không tồn tại (BR-17). Trả đơn đã khôi phục (không có `undo`).
export const undoCancelAsCustomer = async ({
  bookingId,
  eventId,
  userId,
  now = new Date(),
}: {
  bookingId: number;
  eventId: number;
  userId: number;
  now?: Date;
}): Promise<MyBookingView> => {
  const event = await loadCancelEventForUndo(bookingId, eventId);
  if (event.booking.userId !== userId) throw bookingNotFound();
  await undoCancel({ bookingId, event, actor: { kind: "CUSTOMER", userId }, now });
  const row = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: myBookingSelect,
  });
  if (!row) throw bookingNotFound();
  const [view] = await toMyBookingViews([row], userId, now);
  if (!view) throw bookingNotFound();
  return view;
};

// --- Hoàn tác check-in (design ux-power 2.7) -------------------------------------------------------

// Dòng CHECK_IN của đơn → 404; đơn ngoài phạm vi cụm của người gọi (`courtScope`, đọc staff_venues
// MỖI request – cụm vừa bị gỡ → 404, ADR-0011) → 404. Đọc thường, ngoài transaction.
export const loadCheckInEventForUndo = async (
  bookingId: number,
  eventId: number,
  courtScope: Prisma.BookingWhereInput,
) => {
  const event = await prisma.bookingStatusEvent.findFirst({
    where: {
      id: eventId,
      bookingId,
      kind: BookingStatusEventKind.CHECK_IN,
      booking: courtScope,
    },
    select: { id: true, kind: true, actorId: true, actorRole: true, createdAt: true },
  });
  if (!event) throw bookingNotFound();
  return event;
};

export type CheckInEventForUndo = Awaited<ReturnType<typeof loadCheckInEventForUndo>>;

// Hoàn tác check-in: chỉ khoá dòng đơn (như check-in); KHÔNG khoá courts / users và KHÔNG kiểm trùng
// (đơn giữ chỗ suốt thời gian CHECKED_IN). Không đòi còn trong cửa sổ check-in (BR-13). Không email,
// không publishSlots (BR-14, BR-15).
export const undoCheckIn = async ({
  bookingId,
  event,
  actor,
  now = new Date(),
}: {
  bookingId: number;
  event: CheckInEventForUndo;
  actor: { userId: number; role: Role };
  now?: Date;
}): Promise<void> => {
  try {
    await withDeadlockRetry(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
          const latest = await tx.bookingStatusEvent.findFirst({
            where: { bookingId },
            orderBy: { id: "desc" },
            select: { id: true },
          });
          const current = await tx.booking.findUniqueOrThrow({
            where: { id: bookingId },
            select: {
              status: true,
              courtId: true,
              startAt: true,
              cancelledAt: true,
              checkedInById: true,
              checkedInAt: true,
            },
          });
          const available = canUndoStatusEvent({
            event,
            latestId: latest?.id ?? null,
            actorId: actor.userId,
            actorRole: actor.role,
            booking: current,
            courtId: current.courtId,
            now,
            expectedKind: "CHECK_IN",
          });
          if (!available) throw undoNotAvailable();
          const { count } = await tx.booking.updateMany({
            where: { id: bookingId, status: BookingStatus.CHECKED_IN },
            data: {
              status: BookingStatus.CONFIRMED,
              checkedInAt: null,
              checkedInById: null,
            },
          });
          if (count !== 1) throw undoNotAvailable();
          await tx.bookingStatusEvent.create({
            data: {
              bookingId,
              kind: BookingStatusEventKind.UNDO_CHECK_IN,
              actorId: actor.userId,
              actorRole: actor.role,
              fromStatus: BookingStatus.CHECKED_IN,
              toStatus: BookingStatus.CONFIRMED,
              createdAt: now,
            },
          });
        }, LOCKING_TX_OPTIONS),
      { label: "booking.checkInUndo" },
    );
  } catch (err) {
    const code = err instanceof AppError ? err.code : "ERROR";
    logger.info(`[booking.checkInUndo] result=${code} bookingId=${bookingId} eventId=${event.id}`);
    throw err;
  }
  logger.info(`[booking.checkInUndo] result=ok bookingId=${bookingId} eventId=${event.id}`);
};
