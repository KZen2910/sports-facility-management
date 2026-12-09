import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { conflict, courtNotFound, unprocessable, venueNotFound } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isRecordNotFound, isUniqueViolation } from "../../lib/prismaErrors";
import { type CourtItem, courtItemSelect, isBookable, toCourtItem } from "./court.policy";
import type { CourtInput } from "./court.schema";
import { publishSlots } from "../browse/slots.events";

type Tx = Prisma.TransactionClient;

export const COURT_NAME_INDEX = "courts_venue_id_name_key";

const courtNameTaken = () => conflict("COURT_NAME_TAKEN", "Tên sân con đã có trong cụm sân này");
const invalidSport = () => unprocessable("INVALID_SPORT", "Môn không hợp lệ, vui lòng chọn lại");
// Dùng chung với nhập Excel (design excel-import 3.9): cùng câu cho sửa tay và nhập file
export const SPORT_INACTIVE_MESSAGE = "Môn này đang ngừng hoạt động";
const sportInactive = () => unprocessable("SPORT_INACTIVE", SPORT_INACTIVE_MESSAGE);
const courtHasBookings = () =>
  conflict("COURT_HAS_BOOKINGS", "Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới");

// Đơn "chưa huỷ" và đơn "sắp tới" (BR-09: chưa huỷ, giờ bắt đầu >= bây giờ).
export const activeBookingWhere = { status: { not: BookingStatus.CANCELLED } } as const;
export const upcomingBookingWhere = (now = new Date()): Prisma.BookingWhereInput => ({
  ...activeBookingWhere,
  startAt: { gte: now },
});

type CourtCounts = { upcomingBookingCount: number; hasBookings: boolean };

// Số đơn sắp tới và "đã có đơn chưa huỷ" của nhiều sân con: 2 câu groupBy, không N+1.
export const courtBookingCounts = async (courtIds: number[]): Promise<Map<number, CourtCounts>> => {
  const counts = new Map<number, CourtCounts>(
    courtIds.map((id) => [id, { upcomingBookingCount: 0, hasBookings: false }]),
  );
  if (courtIds.length === 0) return counts;

  const [upcoming, active] = await Promise.all([
    prisma.booking.groupBy({
      by: ["courtId"],
      where: { courtId: { in: courtIds }, ...upcomingBookingWhere() },
      _count: { _all: true },
    }),
    prisma.booking.groupBy({
      by: ["courtId"],
      where: { courtId: { in: courtIds }, ...activeBookingWhere },
      _count: { _all: true },
    }),
  ]);
  for (const g of upcoming) {
    const c = counts.get(g.courtId);
    if (c) c.upcomingBookingCount = g._count._all;
  }
  for (const g of active) {
    const c = counts.get(g.courtId);
    if (c) c.hasBookings = g._count._all > 0;
  }
  return counts;
};

// Danh sách CourtItem theo điều kiện, sắp theo tên (frontend sắp lại "Sân 2" trước "Sân 10").
export const listCourtItems = async (where: Prisma.CourtWhereInput): Promise<CourtItem[]> => {
  const courts = await prisma.court.findMany({
    where,
    select: courtItemSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const counts = await courtBookingCounts(courts.map((c) => c.id));
  return courts.map((c) =>
    toCourtItem(c, counts.get(c.id) ?? { upcomingBookingCount: 0, hasBookings: false }),
  );
};

const getCourtItem = async (id: number): Promise<CourtItem> => {
  const [item] = await listCourtItems({ id });
  if (!item) throw courtNotFound();
  return item;
};

// Môn chọn cho sân con phải tồn tại (422 INVALID_SPORT) và đang hoạt động (422 SPORT_INACTIVE).
// Khoá dòng môn FOR SHARE tới khi transaction commit: lệnh ngừng môn (UPDATE sports) phải chờ,
// nên không có sân con mới thuộc môn đã ngừng được tạo sau khi lệnh ngừng commit.
// Thứ tự khoá giống đặt sân (courts trước, rồi sports) để không gây deadlock.
const lockSelectableSport = async (tx: Tx, sportId: number) => {
  const rows = await tx.$queryRaw<{ isActive: unknown }[]>`
    SELECT is_active AS isActive FROM sports WHERE id = ${sportId} FOR SHARE`;
  const sport = rows[0];
  if (!sport) throw invalidSport();
  // BOOLEAN của MySQL là TINYINT(1): driver có thể trả 1 / 0 hoặc true / false
  if (Number(sport.isActive) !== 1) throw sportInactive();
};

// POST /api/admin/venues/:id/courts (design 2.7). Cụm đang ngừng vẫn thêm được (Q-QA-06);
// sân con mới không nhận đơn cho tới khi cụm mở lại (bookable = false).
// Trùng tên trong cụm: dựa vào unique index (venue_id, name), không "kiểm tra rồi tạo".
export const createCourt = async (venueId: number, input: CourtInput): Promise<CourtItem> => {
  try {
    const court = await prisma.$transaction(async (tx) => {
      const venue = await tx.venue.findUnique({ where: { id: venueId }, select: { id: true } });
      if (!venue) throw venueNotFound();
      await lockSelectableSport(tx, input.sportId);
      return tx.court.create({
        data: { name: input.name, venueId, sportId: input.sportId },
        select: courtItemSelect,
      });
    }, LOCKING_TX_OPTIONS);
    // Lưới giờ real-time (realtime-slots điểm 13): sân mới → mọi tab của cụm tải lại; SAU commit
    publishSlots({ kind: "venue", venueId });
    return toCourtItem(court, { upcomingBookingCount: 0, hasBookings: false });
  } catch (err) {
    if (isUniqueViolation(err, COURT_NAME_INDEX)) throw courtNameTaken();
    throw err;
  }
};

// PUT /api/admin/courts/:id (design 2.12). Khoá dòng sân con FOR UPDATE – cùng khoá với đặt sân
// (ADR-0001) – để không có đơn nào lọt vào giữa bước "chưa có đơn" và bước đổi môn.
// Giữ nguyên sportId: chỉ đổi tên, không kiểm tra môn hiện tại còn hoạt động hay không.
// Đổi môn: khoá tiếp dòng môn mới FOR SHARE (courts trước, sports sau – cùng thứ tự với đặt sân).
export const updateCourt = async (id: number, input: CourtInput): Promise<CourtItem> => {
  try {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ sportId: number }[]>`
        SELECT sport_id AS sportId FROM courts WHERE id = ${id} FOR UPDATE`;
      const current = locked[0];
      if (!current) throw courtNotFound();

      if (Number(current.sportId) !== input.sportId) {
        await lockSelectableSport(tx, input.sportId);
        const booking = await tx.booking.findFirst({
          where: { courtId: id, ...activeBookingWhere },
          select: { id: true },
        });
        if (booking) throw courtHasBookings();
      }

      await tx.court.update({
        where: { id },
        data: { name: input.name, sportId: input.sportId },
        select: { id: true },
      });
    }, LOCKING_TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err, COURT_NAME_INDEX)) throw courtNameTaken();
    throw err;
  }
  publishSlots({ kind: "courts", courtIds: [id] }); // realtime-slots điểm 14
  return getCourtItem(id);
};

export type CourtStatusResult = {
  id: number;
  isActive: boolean;
  upcomingBookingCount: number;
  venueActive: boolean;
  sportActive: boolean;
  bookable: boolean;
};

// PATCH /api/admin/courts/:id/status (design 2.8). UPDATE courts tự xếp hàng sau các transaction
// đặt sân đang giữ khoá FOR UPDATE trên dòng này. Mở lại khi cụm / môn đang ngừng: cho phép
// (Q-QA-06), bookable = false. upcomingBookingCount chỉ để tham khảo (Q-QA-10).
export const setCourtStatus = async (id: number, isActive: boolean): Promise<CourtStatusResult> => {
  let court;
  try {
    court = await prisma.court.update({
      where: { id },
      data: { isActive },
      select: courtItemSelect,
    });
  } catch (err) {
    if (isRecordNotFound(err)) throw courtNotFound();
    throw err;
  }
  publishSlots({ kind: "courts", courtIds: [id] }); // realtime-slots điểm 15
  const upcomingBookingCount = await prisma.booking.count({
    where: { courtId: id, ...upcomingBookingWhere() },
  });
  return {
    id: court.id,
    isActive: court.isActive,
    upcomingBookingCount,
    venueActive: court.venue.isActive,
    sportActive: court.sport.isActive,
    bookable: isBookable({
      courtActive: court.isActive,
      venueActive: court.venue.isActive,
      sportActive: court.sport.isActive,
    }),
  };
};
