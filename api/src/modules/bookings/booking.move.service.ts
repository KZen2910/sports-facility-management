import { Prisma } from "../../generated/prisma/client";
import { BookingMoveKind } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isTrue } from "../../lib/rawSql";
import { withDeadlockRetry } from "../../lib/transaction";
import { notifyAfter } from "../notifications/notify";
import { publishSlots } from "../browse/slots.events";
import { quoteBookingPriceDetail } from "../pricing/pricing.service";
import { bookingNotFound } from "./booking.errors";
import { findHoldingInRange } from "./booking.overlap";
import {
  RESCHEDULE_EMAIL_DELAY_MS,
  UNDO_SERVER_MS,
  assertMoveTarget,
  bookingChanged,
  bookingConflict,
  bookingNotMovable,
  isMovable,
  noChange,
  sameSpot,
  undoConflict,
  undoNotAvailable,
} from "./booking.move.rules";
import { priceChanged, toBreakdownView } from "./booking.service";
import type { BookingStatus } from "../../generated/prisma/enums";

// Lõi dời đơn và hoàn tác (design admin-calendar-dnd 2.4, 2.5, ADR-0021). Module admin-bookings
// chỉ gọi (như lõi huỷ nằm ở bookings). Mỗi hàm nhận `now` để test cố định "bây giờ".
//
// THỨ TỰ KHOÁ (không đổi so với toàn hệ thống, ADR-0001 / 0005 / 0009): courts (FOR UPDATE, MỘT câu,
// id tăng dần) → venues / sports (FOR SHARE) → bookings (FOR UPDATE theo khoá chính). Không khoá
// users (hạn mức 10 đơn / 3 chuỗi không đổi – BR-13). Câu đọc thường đầu tiên (snapshot) chỉ được
// chạy SAU mọi khoá. `booking_moves.actor_id` là INT thường nên INSERT không xin khoá S users.

export type MoveInput = {
  bookingId: number;
  courtId: number; // sân đích
  startAt: Date; // giờ bắt đầu mới
  expectedPrice: string;
  expected: { courtId: number; startAt: Date; status: BookingStatus };
};

export type MoveResult = { moveId: number; createdAt: Date };

type LockedCourt = {
  id: number;
  venueId: number;
  sportId: number;
  active: boolean;
};

// CÂU KHOÁ SÂN, PHẢI LÀ CÂU ĐẦU TIÊN của transaction: một câu, không JOIN, id tăng dần – hai lần
// dời chéo (sân 1 → 2 và sân 2 → 1) cùng xin {1, 2} theo cùng thứ tự nên xếp hàng, không deadlock.
export const lockCourts = async (
  tx: Prisma.TransactionClient,
  courtIds: readonly number[],
): Promise<Map<number, LockedCourt>> => {
  const ids = [...new Set(courtIds)].sort((a, b) => a - b);
  const rows = await tx.$queryRaw<
    { id: number; venueId: number; sportId: number; active: unknown }[]
  >`
    SELECT id, venue_id AS venueId, sport_id AS sportId, is_active AS active
    FROM courts WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  return new Map(
    rows.map((r) => [
      Number(r.id),
      {
        id: Number(r.id),
        venueId: Number(r.venueId),
        sportId: Number(r.sportId),
        active: isTrue(r.active),
      },
    ]),
  );
};

const lockBookingRow = async (tx: Prisma.TransactionClient, bookingId: number): Promise<void> => {
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
  if (rows.length === 0) throw bookingNotFound();
};

const bookingStateSelect = {
  id: true,
  courtId: true,
  startAt: true,
  endAt: true,
  status: true,
  totalPrice: true,
} as const satisfies Prisma.BookingSelect;

// Log kết quả lỗi: chỉ mã lỗi và mã đơn, KHÔNG tên, liên hệ, giá kỳ vọng hay body (design 2.10)
const logFailure = async <T>(
  label: string,
  bookingId: number,
  run: () => Promise<T>,
): Promise<T> => {
  try {
    return await run();
  } catch (err) {
    const code = err instanceof AppError ? err.code : "ERROR";
    logger.info(`[${label}] result=${code} bookingId=${bookingId}`);
    throw err;
  }
};

// --- POST /api/admin/bookings/:id/move -----------------------------------------------------------

type BookingState = Prisma.BookingGetPayload<{ select: typeof bookingStateSelect }>;

type MoveContext = {
  courts: Map<number, LockedCourt>;
  target: LockedCourt;
  venue: { active: boolean; openTime: string; closeTime: string };
  sportActive: boolean;
  current: BookingState;
};

// CÂU 1–5 của transaction, ĐÚNG THỨ TỰ KHOÁ: sân cũ + sân đích (một câu, id tăng dần, PHẢI là câu đầu
// tiên) → cụm, môn của sân đích FOR SHARE (Quản lý không ngừng cụm / đổi giờ mở cửa giữa lúc kiểm và
// lúc ghi) → dòng đơn FOR UPDATE (theo khoá chính, không gap lock) → đọc trạng thái đơn. Câu đọc
// thường đầu tiên (snapshot) chỉ được chạy SAU mọi khoá nên thấy bản mới nhất đã commit.
const lockMoveContext = async (
  tx: Prisma.TransactionClient,
  { bookingId, courtId, expected }: Pick<MoveInput, "bookingId" | "courtId" | "expected">,
): Promise<MoveContext> => {
  const courts = await lockCourts(tx, [expected.courtId, courtId]);
  const target = courts.get(courtId);
  if (!target) throw bookingNotFound(); // sân đích không tồn tại → 404

  const venueRows = await tx.$queryRaw<{ active: unknown; openTime: string; closeTime: string }[]>`
    SELECT is_active AS active, open_time AS openTime, close_time AS closeTime
    FROM venues WHERE id = ${target.venueId} FOR SHARE`;
  const sportRows = await tx.$queryRaw<{ active: unknown }[]>`
    SELECT is_active AS active FROM sports WHERE id = ${target.sportId} FOR SHARE`;
  const venue = venueRows[0];
  const sport = sportRows[0];
  if (!venue || !sport) throw bookingNotFound();

  await lockBookingRow(tx, bookingId);
  const current = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: bookingStateSelect,
  });
  return {
    courts,
    target,
    venue: { active: isTrue(venue.active), openTime: venue.openTime, closeTime: venue.closeTime },
    sportActive: isTrue(sport.active),
    current,
  };
};

// Các bước kiểm theo ĐÚNG thứ tự BR-08, mỗi bước dừng ở lỗi đầu tiên: trạng thái web đã thấy ≠ DB →
// BOOKING_CHANGED → BOOKING_NOT_MOVABLE → NO_CHANGE → đích sai (assertMoveTarget) → BOOKING_CONFLICT →
// NO_PRICE_RULE → PRICE_CHANGED. Trả giờ kết thúc mới và giá mới để ghi.
const assertMoveAllowed = async (
  tx: Prisma.TransactionClient,
  ctx: MoveContext,
  input: MoveInput,
  now: Date,
): Promise<{ endAt: Date; totalPrice: Prisma.Decimal }> => {
  const { bookingId, courtId, startAt, expectedPrice, expected } = input;
  const { courts, target, venue, sportActive, current } = ctx;

  if (
    current.courtId !== expected.courtId ||
    current.startAt.getTime() !== expected.startAt.getTime() ||
    current.status !== expected.status
  ) {
    throw bookingChanged();
  }
  if (!isMovable(current, now)) throw bookingNotMovable();
  if (sameSpot({ courtId, startAt }, current)) throw noChange();

  // Đích hợp lệ; thời lượng lấy từ dòng đã khoá (BR-09)
  const endAt = new Date(startAt.getTime() + (current.endAt.getTime() - current.startAt.getTime()));
  const oldCourt = courts.get(current.courtId);
  if (!oldCourt) throw bookingChanged();
  assertMoveTarget({
    oldCourt,
    target: {
      venueId: target.venueId,
      sportId: target.sportId,
      courtActive: target.active,
      venueActive: venue.active,
      sportActive,
      openTime: venue.openTime,
      closeTime: venue.closeTime,
    },
    startAt,
    endAt,
    now,
  });

  // Trùng đơn chưa huỷ khác trên sân đích (bỏ qua chính đơn này, BR-05)
  const clashes = (await findHoldingInRange(tx, courtId, startAt, endAt)).filter(
    (b) => b.id !== bookingId,
  );
  if (clashes.length > 0) throw bookingConflict();

  // Giá tính lại theo phút (ADR-0005); thiếu giá → NO_PRICE_RULE; lệch giá kỳ vọng → PRICE_CHANGED
  // kèm giá mới (so bằng Decimal)
  const { totalPrice, breakdown } = await quoteBookingPriceDetail(tx, courtId, startAt, endAt);
  if (!new Prisma.Decimal(expectedPrice).equals(totalPrice)) {
    throw priceChanged(totalPrice.toString(), toBreakdownView(breakdown));
  }
  return { endAt, totalPrice };
};

// Ghi đơn + lịch sử (created_at = now: hoàn tác đo 30 giây từ đây)
const writeMove = async (
  tx: Prisma.TransactionClient,
  {
    current,
    courtId,
    startAt,
    endAt,
    totalPrice,
    adminId,
    now,
  }: {
    current: BookingState;
    courtId: number;
    startAt: Date;
    endAt: Date;
    totalPrice: Prisma.Decimal;
    adminId: number;
    now: Date;
  },
): Promise<{ id: number; createdAt: Date }> => {
  await tx.booking.update({
    where: { id: current.id },
    data: { courtId, startAt, endAt, totalPrice },
  });
  return tx.bookingMove.create({
    data: {
      bookingId: current.id,
      kind: BookingMoveKind.MOVE,
      actorId: adminId,
      fromCourtId: current.courtId,
      fromStartAt: current.startAt,
      fromEndAt: current.endAt,
      fromPrice: current.totalPrice,
      toCourtId: courtId,
      toStartAt: startAt,
      toEndAt: endAt,
      toPrice: totalPrice,
      createdAt: now,
    },
    select: { id: true, createdAt: true },
  });
};

// Chờ khoá quá 5 giây → 1205 → 503 SERVER_BUSY (errorHandler); deadlock → withDeadlockRetry thử lại cả
// transaction. Thứ tự đọc trong callback: lockMoveContext (khoá) → assertMoveAllowed (BR-08) → writeMove.
export const moveBooking = async (
  input: MoveInput,
  adminId: number,
  now: Date = new Date(),
): Promise<MoveResult> => {
  const { bookingId, courtId, startAt } = input;

  const done = await logFailure("booking.move", bookingId, () =>
    withDeadlockRetry(
      () =>
        prisma.$transaction(async (tx) => {
          const ctx = await lockMoveContext(tx, input);
          const { endAt, totalPrice } = await assertMoveAllowed(tx, ctx, input, now);
          const move = await writeMove(tx, {
            current: ctx.current,
            courtId,
            startAt,
            endAt,
            totalPrice,
            adminId,
            now,
          });
          return {
            moveId: move.id,
            createdAt: move.createdAt,
            venueId: ctx.target.venueId,
            from: ctx.current.startAt,
          };
        }, LOCKING_TX_OPTIONS),
      { label: "booking.move" },
    ),
  );

  // SAU commit (ADR-0014, ADR-0017): lưới giờ công khai (ngày cũ + ngày mới) và email đổi lịch trễ
  publishSlots({ kind: "venueDates", venueId: done.venueId, startAts: [done.from, startAt] });
  notifyAfter(
    { kind: "BOOKING_RESCHEDULED", bookingId, moveId: done.moveId },
    RESCHEDULE_EMAIL_DELAY_MS,
    { owner: adminId },
  );
  logger.info(`[booking.move] result=ok bookingId=${bookingId} moveId=${done.moveId}`);
  return { moveId: done.moveId, createdAt: done.createdAt };
};

// --- POST /api/admin/bookings/:id/move/undo --------------------------------------------------------

// Dòng MOVE của đơn (không phải UNDO, không phải của đơn khác) → 404 (chỉ bookingId + moveId + kind)
export const loadMoveForUndo = async (bookingId: number, moveId: number) => {
  const move = await prisma.bookingMove.findFirst({
    where: { id: moveId, bookingId, kind: BookingMoveKind.MOVE },
  });
  if (!move) throw bookingNotFound();
  return move;
};

type MoveRow = Awaited<ReturnType<typeof loadMoveForUndo>>;

// Hoàn tác = dời về chỗ cũ và trả ĐÚNG GIÁ CŨ (BR-10). Không giữ gì trong bộ nhớ: mọi điều kiện đọc
// từ booking_moves dưới khoá, nên đúng cả khi chạy nhiều tiến trình. KHÔNG kiểm lại sân / cụm hoạt
// động, giờ mở cửa, bảng giá (TL-3): chỉ kiểm trùng giờ và giờ cũ chưa qua.
export const undoMove = async (
  move: MoveRow,
  adminId: number,
  now: Date = new Date(),
): Promise<MoveResult> => {
  const bookingId = move.bookingId;

  const done = await logFailure("booking.moveUndo", bookingId, () =>
    withDeadlockRetry(
      () =>
        prisma.$transaction(async (tx) => {
          // Khoá sân cũ + sân mới của lần dời (một câu, id tăng dần), rồi đơn
          const courts = await lockCourts(tx, [move.fromCourtId, move.toCourtId]);
          await lockBookingRow(tx, bookingId);
          // MAX(id): mọi dòng mới chỉ được ghi khi đang giữ X dòng đơn → không lọt sau khoá
          const latest = await tx.bookingMove.findFirst({
            where: { bookingId },
            orderBy: { id: "desc" },
            select: { id: true },
          });
          const current = await tx.booking.findUniqueOrThrow({
            where: { id: bookingId },
            select: bookingStateSelect,
          });

          const stillThere =
            current.courtId === move.toCourtId &&
            current.startAt.getTime() === move.toStartAt.getTime() &&
            current.totalPrice.equals(move.toPrice);
          const available =
            move.actorId === adminId &&
            now.getTime() - move.createdAt.getTime() <= UNDO_SERVER_MS &&
            latest?.id === move.id &&
            stillThere &&
            isMovable(current, now) &&
            move.fromStartAt.getTime() > now.getTime();
          if (!available) throw undoNotAvailable();

          const clashes = (
            await findHoldingInRange(tx, move.fromCourtId, move.fromStartAt, move.fromEndAt)
          ).filter((b) => b.id !== bookingId);
          if (clashes.length > 0) throw undoConflict();

          await tx.booking.update({
            where: { id: bookingId },
            data: {
              courtId: move.fromCourtId,
              startAt: move.fromStartAt,
              endAt: move.fromEndAt,
              totalPrice: move.fromPrice,
            },
          });
          const undo = await tx.bookingMove.create({
            data: {
              bookingId,
              kind: BookingMoveKind.UNDO,
              actorId: adminId,
              fromCourtId: current.courtId,
              fromStartAt: current.startAt,
              fromEndAt: current.endAt,
              fromPrice: current.totalPrice,
              toCourtId: move.fromCourtId,
              toStartAt: move.fromStartAt,
              toEndAt: move.fromEndAt,
              toPrice: move.fromPrice,
              createdAt: now,
            },
            select: { id: true, createdAt: true },
          });
          // Sân cũ luôn có (đã khoá ở trên); thiếu thì bỏ phát sự kiện thay vì phát nhầm cụm 0
          const venueId = courts.get(move.fromCourtId)?.venueId;
          return { moveId: undo.id, createdAt: undo.createdAt, venueId, was: current.startAt };
        }, LOCKING_TX_OPTIONS),
      { label: "booking.moveUndo" },
    ),
  );

  if (done.venueId === undefined) {
    logger.warn(`[booking.moveUndo] slots_not_published bookingId=${bookingId} reason=no_venue`);
  } else {
    publishSlots({
      kind: "venueDates",
      venueId: done.venueId,
      startAts: [done.was, move.fromStartAt],
    });
  }
  notifyAfter(
    { kind: "BOOKING_RESCHEDULED", bookingId, moveId: done.moveId },
    RESCHEDULE_EMAIL_DELAY_MS,
    {
      owner: adminId,
    },
  );
  logger.info(`[booking.moveUndo] result=ok bookingId=${bookingId} moveId=${done.moveId}`);
  return { moveId: done.moveId, createdAt: done.createdAt };
};
