import { type Prisma } from "../../generated/prisma/client";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { type DemoViewer, hidesContactOf } from "../../lib/demoViewer";
import { demoAccountReadonly } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { prisma } from "../../lib/prisma";
import {
  MINUTE_MS,
  addDaysToDateString,
  dayOfWeekOfDateString,
  diffMinutes,
  hhmmToMinutes,
  overlaps,
  vietnamDateString,
  vietnamDayStartUtc,
  vnDateRange,
} from "../../utils/time";
import { byCourtOrder } from "../../lib/courtOrder";
import { bookingNotFound } from "../bookings/booking.errors";
import {
  MOVE_STEP_MINUTES,
  MOVE_WINDOW_DAYS,
  UNDO_UI_MS,
  bookingNotMovable,
  isMovable,
  outOfMoveWindow,
} from "../bookings/booking.move.rules";
import { loadMoveForUndo, moveBooking, undoMove } from "../bookings/booking.move.service";
import { calcPriceDetail, toSlot } from "../pricing/pricing.calc";
import type { MoveBody, MoveOptionsQuery, UndoBody } from "./adminMove.schema";
import { getAdminBooking } from "./adminBookings.service";
import type { AdminBookingDetail } from "./adminBookings.view";

// Dời đơn, hoàn tác, xem lựa chọn dời của Quản lý (design admin-calendar-dnd 2.3–2.5). Lõi khoá /
// ghi nằm ở bookings/booking.move.service.ts; module này lo quyền demo, đọc lựa chọn và dựng
// response. Mỗi hàm nhận `now` để test cố định "bây giờ".

type Meta = { serverTime: string };
const metaOf = (now: Date): Meta => ({ serverTime: now.toISOString() });

// Quản lý demo chỉ dời / hoàn tác đơn của tài khoản seed (BR-14), như cancelAsAdmin (TB-1)
export const DEMO_MOVE_MESSAGE = "Tài khoản demo không được dời đơn này";

const assertDemoMayMove = (viewer: DemoViewer, ownerId: number) => {
  if (hidesContactOf(viewer, ownerId)) throw demoAccountReadonly(DEMO_MOVE_MESSAGE);
};

// Chủ đơn: 404 nếu không có đơn; demo → 403 (chỉ chạy câu SQL demo khi người gọi là demo)
const assertMayMoveOwnerOf = async (bookingId: number, adminId: number): Promise<void> => {
  const owner = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { userId: true },
  });
  if (!owner) throw bookingNotFound();
  const viewer = await loadDemoViewer(adminId);
  if (viewer.isDemo) assertDemoMayMove(viewer, owner.userId);
};

// ----- POST /api/admin/bookings/:id/move -----

export type MoveResponse = {
  data: { booking: AdminBookingDetail; move: { id: number; undoUntil: string } };
  meta: Meta;
};

export const moveAsAdmin = async (
  bookingId: number,
  adminId: number,
  body: MoveBody,
  now: Date = new Date(),
): Promise<MoveResponse> => {
  await assertMayMoveOwnerOf(bookingId, adminId);
  const move = await moveBooking(
    {
      bookingId,
      courtId: body.courtId,
      startAt: body.startAt,
      expectedPrice: body.expectedPrice,
      expected: body.expected,
    },
    adminId,
    now,
  );
  const { data } = await getAdminBooking(bookingId, adminId, now);
  return {
    data: {
      booking: data,
      // Web đếm hạn hoàn tác theo serverTime, không theo đồng hồ máy
      move: {
        id: move.moveId,
        undoUntil: new Date(move.createdAt.getTime() + UNDO_UI_MS).toISOString(),
      },
    },
    meta: metaOf(now),
  };
};

// ----- POST /api/admin/bookings/:id/move/undo -----

export const undoAsAdmin = async (
  bookingId: number,
  adminId: number,
  body: UndoBody,
  now: Date = new Date(),
): Promise<{ data: { booking: AdminBookingDetail }; meta: Meta }> => {
  // 404 (dòng MOVE của đúng đơn) trước, rồi 403 demo
  const move = await loadMoveForUndo(bookingId, body.moveId);
  await assertMayMoveOwnerOf(bookingId, adminId);
  await undoMove(move, adminId, now);
  const { data } = await getAdminBooking(bookingId, adminId, now);
  return { data: { booking: data }, meta: metaOf(now) };
};

// ----- GET /api/admin/bookings/:id/move-options -----

export type MoveSlotStatus = "FREE" | "BUSY" | "PAST" | "CURRENT";

export type MoveOptions = {
  booking: {
    id: number;
    courtId: number;
    startAt: string;
    endAt: string;
    durationMinutes: number;
    totalPrice: string;
  };
  date: string;
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  courts: Array<{
    id: number;
    name: string;
    slots: Array<{ startAt: string; status: MoveSlotStatus; totalPrice: string | null }>;
  }>;
};

// Chỉ đọc, không transaction, không khoá. Số câu cố định (không phụ thuộc số sân / đơn):
//   (1) đơn + sân hiện tại + cụm + môn   (2) sân cùng cụm, cùng môn, đang hoạt động
//   (3) price_rules của các sân đó cho thứ của `date`   (4) đơn giữ chỗ của các sân đó trong ngày VN
// Tình trạng chỉ để GỢI Ý; POST kiểm lại dưới khoá. Không trả tên / liên hệ của đơn khác (chỉ BUSY).
export const getMoveOptions = async (
  bookingId: number,
  query: MoveOptionsQuery,
  adminId: number,
  now: Date = new Date(),
): Promise<{ data: MoveOptions; meta: Meta }> => {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      courtId: true,
      startAt: true,
      endAt: true,
      status: true,
      totalPrice: true,
      court: {
        select: {
          venueId: true,
          sportId: true,
          sport: { select: { isActive: true } },
          venue: { select: { isActive: true, openTime: true, closeTime: true } },
        },
      },
    },
  });
  if (!booking) throw bookingNotFound();
  const viewer = await loadDemoViewer(adminId);
  if (viewer.isDemo) assertDemoMayMove(viewer, booking.userId);
  if (!isMovable(booking, now)) throw bookingNotMovable();

  const { date } = query;
  const today = vietnamDateString(now);
  if (date < today || date > addDaysToDateString(today, MOVE_WINDOW_DAYS)) throw outOfMoveWindow();

  const { venue, sport } = booking.court;
  const duration = diffMinutes(booking.startAt, booking.endAt);
  const open = hhmmToMinutes(venue.openTime);
  const close = hhmmToMinutes(venue.closeTime);

  // (2) courtId lọc thêm: sân khác cụm / khác môn / ngừng → không có trong kết quả (Q-QA-3)
  const courts =
    venue.isActive && sport.isActive
      ? await prisma.court.findMany({
          where: {
            venueId: booking.court.venueId,
            sportId: booking.court.sportId,
            isActive: true,
            ...(query.courtId === undefined ? {} : { id: query.courtId }),
          },
          select: { id: true, name: true, sport: { select: { name: true } } },
        })
      : [];

  const base = {
    booking: {
      id: booking.id,
      courtId: booking.courtId,
      startAt: booking.startAt.toISOString(),
      endAt: booking.endAt.toISOString(),
      durationMinutes: duration,
      totalPrice: booking.totalPrice.toString(),
    },
    date,
    openTime: venue.openTime,
    closeTime: venue.closeTime,
    slotMinutes: MOVE_STEP_MINUTES,
  };
  if (courts.length === 0) return { data: { ...base, courts: [] }, meta: metaOf(now) };

  const courtIds = courts.map((c) => c.id);
  const dayStart = vietnamDayStartUtc(date);
  const [rules, busy] = await Promise.all([
    prisma.priceRule.findMany({
      where: { courtId: { in: courtIds }, dayOfWeek: dayOfWeekOfDateString(date) },
      select: { courtId: true, startTime: true, endTime: true, pricePerHour: true },
    }),
    prisma.booking.findMany({
      where: {
        courtId: { in: courtIds },
        status: { in: HOLDING_STATUSES },
        startAt: vnDateRange(date, date),
      } satisfies Prisma.BookingWhereInput,
      select: { id: true, courtId: true, startAt: true, endAt: true },
    }),
  ]);

  const starts: number[] = [];
  for (
    let s = Math.ceil(open / MOVE_STEP_MINUTES) * MOVE_STEP_MINUTES;
    s + duration <= close;
    s += MOVE_STEP_MINUTES
  ) {
    starts.push(s);
  }

  return {
    data: {
      ...base,
      courts: [...courts].sort(byCourtOrder).map((court) => {
        const slotRules = rules.filter((r) => r.courtId === court.id).map(toSlot);
        const others = busy.filter((b) => b.courtId === court.id && b.id !== booking.id);
        return {
          id: court.id,
          name: court.name,
          slots: starts.map((s) => {
            const startAt = new Date(dayStart.getTime() + s * MINUTE_MS);
            const endAt = new Date(startAt.getTime() + duration * MINUTE_MS);
            let status: MoveSlotStatus = "FREE";
            if (court.id === booking.courtId && startAt.getTime() === booking.startAt.getTime()) {
              status = "CURRENT";
            } else if (startAt.getTime() <= now.getTime()) {
              status = "PAST";
            } else if (others.some((b) => overlaps(startAt, endAt, b.startAt, b.endAt))) {
              status = "BUSY";
            }
            const price = calcPriceDetail(slotRules, s, s + duration)?.totalPrice ?? null;
            return {
              startAt: startAt.toISOString(),
              status,
              totalPrice: price === null ? null : price.toString(),
            };
          }),
        };
      }),
    },
    meta: metaOf(now),
  };
};
