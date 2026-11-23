import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { byCourtOrder, viCollator } from "../../lib/courtOrder";
import { venueNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { bookingNotFound } from "../bookings/booking.cancel.rules";
import { checkInBooking } from "../bookings/booking.checkin.service";
import { SLOT_MINUTES } from "../browse/browse.calc";
import { minutesToHhmm } from "../pricing/pricing.calc";
import { type StaffActor, bookingScopeWhere, venueScopeWhere } from "./staff.scope";
import {
  type StaffBookingItem,
  type StaffBookingRow,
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
const loadCheckerNames = async (rows: readonly StaffBookingRow[]) => {
  const ids = checkerIdsOf(rows);
  if (ids.length === 0) return new Map<number, string>();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  return new Map(users.map((u) => [u.id, u.name]));
};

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

export type StaffCourtSchedule = {
  id: number;
  name: string;
  isActive: boolean;
  sport: { id: number; name: string };
  bookings: StaffBookingItem[];
};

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

  // 3 – tên người check-in (chỉ khi có)
  const checkerNames = await loadCheckerNames(rows);

  const byCourt = new Map<number, StaffBookingItem[]>();
  for (const row of rows) {
    const list = byCourt.get(row.courtId) ?? [];
    list.push(toStaffBookingItem(row, checkerNames));
    byCourt.set(row.courtId, list);
  }

  // Sân hiện: sân đang hoạt động + sân ngừng có đơn hôm nay (BR-10, Q10)
  const courts = venue.courts
    .filter((c) => c.isActive || byCourt.has(c.id))
    .sort(byCourtOrder)
    .map((c) => ({
      id: c.id,
      name: c.name,
      isActive: c.isActive,
      sport: { id: c.sport.id, name: c.sport.name },
      bookings: byCourt.get(c.id) ?? [],
    }));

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

export const checkInForStaff = async (
  actor: StaffActor,
  bookingId: number,
  now: Date = new Date(),
): Promise<{ data: StaffBookingItem; meta: Meta }> => {
  await checkInBooking({
    bookingId,
    actor: { userId: actor.userId },
    courtScope: bookingScopeWhere(actor),
    now,
  });
  // Đọc lại theo khoá chính (cùng select với lịch)
  const row = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: staffBookingSelect,
  });
  // Không thể xảy ra (đơn không bị xoá); phòng hờ để không trả 200 rỗng
  if (!row) throw bookingNotFound();
  const item = toStaffBookingItem(row, await loadCheckerNames([row]));
  return { data: item, meta: metaOf(now) };
};
