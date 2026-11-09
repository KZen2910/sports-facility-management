import type { Prisma } from "../../generated/prisma/client";
import { AppError, conflict } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isRecordNotFound, isUniqueViolation } from "../../lib/prismaErrors";
import type { CourtItem } from "../courts/court.policy";
import { listCourtItems, upcomingBookingWhere, venueNotFound } from "../courts/court.service";
import { countOutsideHours } from "./venue.hours";
import type { CreateVenueInput, ListVenuesQuery, UpdateVenueInput } from "./venue.schema";

const SLUG_INDEX = "venues_slug_key";

const slugTaken = () => conflict("SLUG_TAKEN", "Đường dẫn này đã được dùng cho cụm sân khác");

const venueSelect = {
  id: true,
  name: true,
  slug: true,
  address: true,
  description: true,
  openTime: true,
  closeTime: true,
  isActive: true,
} as const satisfies Prisma.VenueSelect;

type VenueRow = Prisma.VenueGetPayload<{ select: typeof venueSelect }>;

export type VenueListItem = Omit<VenueRow, "description"> & {
  courtCount: number;
  activeCourtCount: number;
};

export type VenueDetail = VenueRow & { upcomingBookingCount: number; courts: CourtItem[] };

export type Paginated<T> = {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
};

// LIKE coi % và _ là ký tự đại diện, \ là ký tự thoát: thoát cả ba để tìm đúng chuỗi người dùng gõ.
export const escapeLike = (q: string): string => q.replace(/[\\%_]/g, (ch) => `\\${ch}`);

// GET /api/admin/venues (design 2.2). Tìm trong tên hoặc slug (collation không phân biệt hoa
// thường), lọc trạng thái, sắp name ASC, id ASC (BR-12). Đếm sân con bằng 1 câu groupBy.
export const listVenues = async (query: ListVenuesQuery): Promise<Paginated<VenueListItem>> => {
  const { q, status, page, pageSize } = query;
  const where: Prisma.VenueWhereInput = {};
  if (status !== "all") where.isActive = status === "active";
  if (q) {
    const pattern = escapeLike(q);
    where.OR = [{ name: { contains: pattern } }, { slug: { contains: pattern } }];
  }

  const [total, venues] = await Promise.all([
    prisma.venue.count({ where }),
    prisma.venue.findMany({
      where,
      select: { ...venueSelect, description: false },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const ids = venues.map((v) => v.id);
  const groups =
    ids.length === 0
      ? []
      : await prisma.court.groupBy({
          by: ["venueId", "isActive"],
          where: { venueId: { in: ids } },
          _count: { _all: true },
        });
  const counts = new Map<number, { courtCount: number; activeCourtCount: number }>();
  for (const g of groups) {
    const c = counts.get(g.venueId) ?? { courtCount: 0, activeCourtCount: 0 };
    c.courtCount += g._count._all;
    // Chỉ theo cờ của sân con, không trừ sân thuộc môn đang ngừng (Q-QA-04)
    if (g.isActive) c.activeCourtCount += g._count._all;
    counts.set(g.venueId, c);
  }

  return {
    data: venues.map((v) => ({
      ...v,
      ...(counts.get(v.id) ?? { courtCount: 0, activeCourtCount: 0 }),
    })),
    meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
};

// Số đơn sắp tới của cả cụm, gồm cả sân con đã ngừng (Q-QA-05).
const countVenueUpcoming = (venueId: number) =>
  prisma.booking.count({ where: { court: { venueId }, ...upcomingBookingWhere() } });

// GET /api/admin/venues/:id (design 2.4).
export const getVenue = async (id: number): Promise<VenueDetail> => {
  const venue = await prisma.venue.findUnique({ where: { id }, select: venueSelect });
  if (!venue) throw venueNotFound();
  const [courts, upcomingBookingCount] = await Promise.all([
    listCourtItems({ venueId: id }),
    countVenueUpcoming(id),
  ]);
  return { ...venue, upcomingBookingCount, courts };
};

// Chỉ ghi các trường đã validate (không truyền thẳng body). isActive không đổi ở đây.
const venueData = (input: CreateVenueInput) => ({
  name: input.name,
  slug: input.slug,
  address: input.address,
  description: input.description,
  openTime: input.openTime,
  closeTime: input.closeTime,
});

// POST /api/admin/venues (design 2.3). Không kiểm tra slug trước (dễ đua): để unique index
// venues_slug_key chặn và đổi P2002 thành 409 SLUG_TAKEN. Slug đã được đổi về chữ thường.
export const createVenue = async (input: CreateVenueInput): Promise<VenueDetail> => {
  try {
    const venue = await prisma.venue.create({
      data: { ...venueData(input), isActive: true },
      select: venueSelect,
    });
    return { ...venue, upcomingBookingCount: 0, courts: [] };
  } catch (err) {
    if (isUniqueViolation(err, SLUG_INDEX)) throw slugTaken();
    throw err;
  }
};

// PUT /api/admin/venues/:id (design 2.5, 2.11). Khoá dòng cụm FOR UPDATE: đơn mới vào cụm (giữ
// FOR SHARE trên dòng này) phải chờ, nên số đơn ngoài khung đếm được là đúng tới lúc commit.
// Có đơn sắp tới ngoài khung mới mà chưa xác nhận → 409 HOURS_CONFLICT_BOOKINGS, không lưu gì.
// Không sửa / huỷ đơn nào (BR-05).
export const updateVenue = async (id: number, input: UpdateVenueInput): Promise<VenueDetail> => {
  try {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ openTime: string; closeTime: string }[]>`
        SELECT open_time AS openTime, close_time AS closeTime FROM venues WHERE id = ${id} FOR UPDATE`;
      const current = locked[0];
      if (!current) throw venueNotFound();

      const hoursChanged =
        current.openTime !== input.openTime || current.closeTime !== input.closeTime;
      if (hoursChanged && !input.confirmOutsideHours) {
        const upcoming = await tx.booking.findMany({
          where: { court: { venueId: id }, ...upcomingBookingWhere() },
          select: { startAt: true, endAt: true },
        });
        const count = countOutsideHours(upcoming, input.openTime, input.closeTime);
        if (count > 0) {
          throw new AppError(
            409,
            "HOURS_CONFLICT_BOOKINGS",
            `Có ${count} đơn sắp tới nằm ngoài giờ mở cửa mới`,
            { count },
          );
        }
      }

      await tx.venue.update({ where: { id }, data: venueData(input), select: { id: true } });
    }, LOCKING_TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err, SLUG_INDEX)) throw slugTaken();
    throw err;
  }
  return getVenue(id);
};

export type VenueStatusResult = { id: number; isActive: boolean; upcomingBookingCount: number };

// PATCH /api/admin/venues/:id/status (design 2.6). Idempotent, không chặn khi còn đơn sắp tới
// [Q5], không đổi cờ sân con (BR-08). UPDATE chờ các đơn đang giữ FOR SHARE trên dòng cụm.
// upcomingBookingCount chỉ để tham khảo (Q-QA-10).
export const setVenueStatus = async (id: number, isActive: boolean): Promise<VenueStatusResult> => {
  try {
    await prisma.venue.update({ where: { id }, data: { isActive }, select: { id: true } });
  } catch (err) {
    if (isRecordNotFound(err)) throw venueNotFound();
    throw err;
  }
  return { id, isActive, upcomingBookingCount: await countVenueUpcoming(id) };
};
