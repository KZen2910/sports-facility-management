import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { viCollator } from "../../lib/courtOrder";
import { type DemoViewer, hidesContactOf } from "../../lib/demoViewer";
import { demoAccountReadonly, venueNotFound } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import { minutesToHhmm } from "../../utils/time";
import { bookingNotFound } from "../bookings/booking.errors";
import { loadOriginStarts } from "../bookings/booking.move.read";
import { checkInBooking } from "../bookings/booking.checkin.service";
import { type UndoInfo, undoInfoOf } from "../bookings/booking.undo.read";
import { loadCheckInEventForUndo, undoCheckIn } from "../bookings/booking.undo.service";
import { SLOT_MINUTES } from "../browse/browse.calc";
import { type StaffActor, bookingScopeWhere, venueScopeWhere } from "./staff.scope";
import {
  type StaffBookingItem,
  type StaffBookingRow,
  type StaffCourtSchedule,
  buildCourts,
  originInputOf,
  checkerIdsOf,
  gridBounds,
  staffBookingSelect,
  summarize,
  toStaffBookingItem,
  todayRange,
} from "./staff.view";

// Lịch sân hôm nay và check-in của nhân viên (design staff-schedule 2.3–2.5, ADR-0011).
// Chỉ đọc (trừ check-in), không transaction, không khoá. Cụm được gán đọc DB MỖI request (BR-01).
// Mỗi hàm nhận `now` để test cố định "bây giờ".

type Meta = { serverTime: string };
const metaOf = (now: Date): Meta => ({ serverTime: now.toISOString() });

// Tên người check-in: một câu IN, chỉ khi có id (design 2.3 bước 3). Id mồ côi không có trong Map.
const loadCheckerNames = (rows: readonly StaffBookingRow[]) => loadUserNames(checkerIdsOf(rows));

// ----- GET /api/staff/venues (design 2.5, US-02) -----

export type StaffVenueOption = { id: number; slug: string; name: string; isActive: boolean };

// MỘT câu: cụm trong phạm vi, đang hoạt động HOẶC hôm nay còn đơn chưa huỷ (BR-10, Q10). Sắp tên
// A→Z kiểu tiếng Việt [Q15]. Mảng rỗng = chưa được gán (AC-02.3), không phải lỗi.
export const listStaffVenues = async (
  actor: StaffActor,
  now: Date = new Date(),
): Promise<{ data: StaffVenueOption[]; meta: Meta }> => {
  const { from, to } = todayRange(now);
  const venues = await prisma.venue.findMany({
    where: {
      ...venueScopeWhere(actor),
      OR: [
        { isActive: true },
        {
          courts: {
            some: {
              bookings: {
                some: { status: { in: HOLDING_STATUSES }, startAt: { gte: from, lt: to } },
              },
            },
          },
        },
      ],
    },
    select: { id: true, slug: true, name: true, isActive: true },
  });
  venues.sort((a, b) => viCollator.compare(a.name, b.name) || a.id - b.id);
  return { data: venues, meta: metaOf(now) };
};

// ----- GET /api/staff/venues/:slug/schedule (design 2.3, US-01, US-03) -----

export type { StaffCourtSchedule };

export type StaffSchedule = {
  date: string;
  venue: {
    id: number;
    slug: string;
    name: string;
    isActive: boolean;
    openTime: string;
    closeTime: string;
  };
  slotMinutes: number;
  gridStart: string;
  gridEnd: string;
  summary: { total: number; checkedIn: number };
  courts: StaffCourtSchedule[];
};

export const getStaffSchedule = async (
  actor: StaffActor,
  slug: string,
  now: Date = new Date(),
): Promise<{ data: StaffSchedule; meta: Meta }> => {
  // 1 – cụm và quyền trong cùng một câu. Không tồn tại / không được gán → cùng 404 [Q4]. Cụm ngừng
  // mà vẫn được gán → 200 (TL-6).
  const venue = await prisma.venue.findFirst({
    where: { slug, ...venueScopeWhere(actor) },
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
      openTime: true,
      closeTime: true,
      courts: {
        select: {
          id: true,
          name: true,
          isActive: true,
          sport: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (!venue) throw venueNotFound();

  // 2 – đơn chưa huỷ có startAt trong ngày VN (BR-02). court_id IN (…) để MySQL dùng range trên
  // bookings(court_id, start_at, end_at, status); Prisma nạp khách / chuỗi bằng câu IN theo lô.
  const { date, from, to } = todayRange(now);
  const courtIds = venue.courts.map((c) => c.id);
  const rows: StaffBookingRow[] =
    courtIds.length === 0
      ? []
      : await prisma.booking.findMany({
          where: {
            courtId: { in: courtIds },
            status: { in: HOLDING_STATUSES },
            startAt: { gte: from, lt: to },
          },
          select: staffBookingSelect,
          orderBy: [{ startAt: "asc" }, { id: "asc" }],
        });

  // 3 – tên người check-in (chỉ khi có); nhân viên demo → che số điện thoại khách thật
  // (admin-bookings C-1; không chạy câu nào khi DEMO_READONLY_EMAILS rỗng)
  // + ngày gốc của buổi định kỳ đã dời cho "Buổi k/n" (TL-6; 0 câu nếu hôm nay không có đơn định kỳ)
  const [checkerNames, viewer, originStarts] = await Promise.all([
    loadCheckerNames(rows),
    loadDemoViewer(actor.userId),
    loadOriginStarts(rows.map(originInputOf)),
  ]);

  // 4 – gom đơn theo sân, lọc, sắp (hàm thuần, không thêm câu SQL)
  const courts = buildCourts(venue.courts, rows, checkerNames, viewer, originStarts);

  const grid = gridBounds(venue.openTime, venue.closeTime, rows);
  return {
    data: {
      date,
      venue: {
        id: venue.id,
        slug: venue.slug,
        name: venue.name,
        isActive: venue.isActive,
        openTime: venue.openTime,
        closeTime: venue.closeTime,
      },
      slotMinutes: SLOT_MINUTES,
      gridStart: minutesToHhmm(grid.start),
      gridEnd: minutesToHhmm(grid.end),
      summary: summarize(rows),
      courts,
    },
    meta: metaOf(now),
  };
};

// ----- POST /api/staff/bookings/:id/check-in (design 2.4, US-04, US-05) -----

// people H-1 (2026-11-24, giống TB-1 của admin-bookings): trên bản demo công khai ai cũng đăng nhập
// được nhân viên demo (staff@, staff2@) nên chỉ cho check-in đơn của tài khoản seed; đơn khách thật →
// 403 DEMO_ACCOUNT_READONLY. Kiểm TRƯỚC câu UPDATE, chỉ khi người check-in là demo (chế độ demo tắt →
// loadDemoViewer không chạy câu nào, luồng như cũ). Đọc theo phạm vi cụm: đơn ngoài phạm vi / không
// tồn tại → bỏ qua, lõi check-in trả 404 như cũ (không lộ đơn tồn tại). Chủ đơn không đổi được nên
// đọc thường là đủ.
export const DEMO_CHECKIN_MESSAGE = "Tài khoản demo không được check-in đơn này";

const assertDemoMayCheckIn = async (actor: StaffActor, bookingId: number, viewer: DemoViewer) => {
  if (!viewer.isDemo) return;
  const owner = await prisma.booking.findFirst({
    where: { ...bookingScopeWhere(actor), id: bookingId },
    select: { userId: true },
  });
  if (owner && hidesContactOf(viewer, owner.userId)) {
    throw demoAccountReadonly(DEMO_CHECKIN_MESSAGE);
  }
};

export const checkInForStaff = async (
  actor: StaffActor,
  bookingId: number,
  now: Date = new Date(),
): Promise<{ data: StaffBookingItem & { undo: UndoInfo }; meta: Meta }> => {
  const viewer = await loadDemoViewer(actor.userId);
  await assertDemoMayCheckIn(actor, bookingId, viewer);
  const done = await checkInBooking({
    bookingId,
    actor: { userId: actor.userId, role: actor.role },
    courtScope: bookingScopeWhere(actor),
    now,
  });
  const item = await readStaffItem(bookingId, viewer);
  // ux-power 2.6: `undo` để web hiện toast "Hoàn tác" (đếm theo meta.serverTime)
  return { data: { ...item, undo: undoInfoOf(done) }, meta: metaOf(now) };
};

// Đọc lại theo khoá chính (cùng select với lịch)
const readStaffItem = async (bookingId: number, viewer: DemoViewer): Promise<StaffBookingItem> => {
  const row = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: staffBookingSelect,
  });
  // Không thể xảy ra (đơn không bị xoá); phòng hờ để không trả 200 rỗng
  if (!row) throw bookingNotFound();
  const [names, originStarts] = await Promise.all([
    loadCheckerNames([row]),
    loadOriginStarts([originInputOf(row)]),
  ]);
  return toStaffBookingItem(row, names, viewer, originStarts);
};

// ----- POST /api/staff/bookings/:id/check-in/undo (ux-power 2.7, US-04) -----

// Thứ tự: 404 (không có sự kiện CHECK_IN của đơn / đơn ngoài cụm được gán) → 403 demo → 422 trong lõi
export const undoCheckInForStaff = async (
  actor: StaffActor,
  bookingId: number,
  eventId: number,
  clock?: Date,
): Promise<{ data: StaffBookingItem; meta: Meta }> => {
  const event = await loadCheckInEventForUndo(bookingId, eventId, bookingScopeWhere(actor));
  const viewer = await loadDemoViewer(actor.userId);
  await assertDemoMayCheckIn(actor, bookingId, viewer);
  await undoCheckIn({
    bookingId,
    event,
    actor: { userId: actor.userId, role: actor.role },
    ...(clock ? { clock } : {}),
  });
  return { data: await readStaffItem(bookingId, viewer), meta: metaOf(clock ?? new Date()) };
};
