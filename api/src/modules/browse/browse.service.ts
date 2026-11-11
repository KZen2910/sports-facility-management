import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import { escapeLike } from "../../lib/like";
import { prisma } from "../../lib/prisma";
import {
  MINUTES_PER_DAY,
  dayOfWeekOfDateString,
  hhmmToMinutes,
  vietnamDayStartUtc,
} from "../../utils/time";
import { venueNotFound } from "../courts/court.service";
import { minutesToHhmm, toSlot } from "../pricing/pricing.calc";
import {
  type BookingSpan,
  type Cell,
  type PriceGroup,
  type RuleRow,
  SLOT_MINUTES,
  buildCourtCells,
  groupPriceTable,
  isCourtFreeFor,
  minPriceWithinHours,
} from "./browse.calc";
import type { ListVenuesQuery } from "./browse.schema";

// Tra cứu công khai (design venue-browse 2): chỉ đọc, không cần đăng nhập, mọi vai trò nhận cùng
// dữ liệu. Chỉ `select` cột công khai: không trả isActive, createdAt, thông tin người đặt (BR-10).
// Mỗi hàm nhận `now` để test cố định "bây giờ".

// Trần số cụm nạp vào bộ nhớ cho danh sách (lọc giá / giờ trống làm trong bộ nhớ, mục 5.1).
export const MAX_BROWSE_CANDIDATES = 500;
// Khung kiểm tra "còn trống" ở danh sách cụm (Q4): 60 phút bắt đầu từ `time`.
export const AVAILABILITY_FILTER_MINUTES = 60;
// Số cụm tối đa trong sitemap
export const MAX_SITEMAP_VENUES = 5000;

const MINUTE_MS = 60_000;

// Đơn còn giữ chỗ (đơn CANCELLED không tính, BR-09)
const HOLDING_STATUSES = [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];

// BR-02. Sân con hiển thị = sân con, môn đang hoạt động (cụm kiểm ở câu ngoài). Dùng ở MỌI câu.
export const visibleCourtWhere = (sportId?: number): Prisma.CourtWhereInput => ({
  isActive: true,
  sport: { isActive: true, ...(sportId !== undefined && { id: sportId }) },
});

const priceRuleSelect = {
  dayOfWeek: true,
  startTime: true,
  endTime: true,
  pricePerHour: true,
} as const satisfies Prisma.PriceRuleSelect;

const sportSelect = { id: true, name: true } as const satisfies Prisma.SportSelect;

type SportItem = { id: number; name: string };

// Thứ tự tên kiểu tiếng Việt, số theo giá trị: "Sân 2" trước "Sân 10".
const collator = new Intl.Collator("vi", { numeric: true });

const uniqueSports = (courts: Array<{ sport: SportItem }>): SportItem[] => {
  const map = new Map<number, SportItem>();
  for (const c of courts) map.set(c.sport.id, { id: c.sport.id, name: c.sport.name });
  return [...map.values()].sort((a, b) => collator.compare(a.name, b.name) || a.id - b.id);
};

// Sắp sân con theo tên môn rồi tên sân (design 2.5); lưới giờ dùng cùng thứ tự.
const byCourtOrder = <T extends { id: number; name: string; sport: { name: string } }>(
  a: T,
  b: T,
) =>
  collator.compare(a.sport.name, b.sport.name) || collator.compare(a.name, b.name) || a.id - b.id;

const decimalString = (value: Prisma.Decimal | null): string | null =>
  value === null ? null : value.toString();

const minDecimal = (values: Array<Prisma.Decimal | null>): Prisma.Decimal | null =>
  values.reduce<Prisma.Decimal | null>(
    (min, v) => (v !== null && (min === null || v.lt(min)) ? v : min),
    null,
  );

// ----- GET /api/sports (design 2.3, TL-6) -----

export const listSports = async (): Promise<{ data: SportItem[] }> => {
  const data = await prisma.sport.findMany({
    where: { isActive: true, courts: { some: { isActive: true, venue: { isActive: true } } } },
    select: sportSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return { data };
};

// ----- GET /api/venues (design 2.4) -----

export type VenueCard = {
  id: number;
  slug: string;
  name: string;
  address: string;
  openTime: string;
  closeTime: string;
  sports: SportItem[];
  fromPrice: string | null;
};

export type AvailableSlot = { date: string; start: string; end: string };

export type VenueList = {
  data: VenueCard[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    availableSlot: AvailableSlot | null;
  };
};

type ListOptions = { now?: Date; maxCandidates?: number };

export const listVenues = async (
  query: ListVenuesQuery,
  { now = new Date(), maxCandidates = MAX_BROWSE_CANDIDATES }: ListOptions = {},
): Promise<VenueList> => {
  const { sport, q, minPrice, maxPrice, date, time, page, pageSize, sort } = query;

  // Câu 1: cụm hiển thị (có ≥ 1 sân con hiển thị, đúng môn nếu lọc) + sân con hiển thị + bảng giá.
  // Prisma nạp quan hệ bằng câu IN theo lô, số câu không tăng theo số cụm.
  const where: Prisma.VenueWhereInput = {
    isActive: true,
    courts: { some: visibleCourtWhere(sport) },
  };
  if (q) {
    const pattern = escapeLike(q);
    where.OR = [{ name: { contains: pattern } }, { address: { contains: pattern } }];
  }
  const rows = await prisma.venue.findMany({
    where,
    select: {
      id: true,
      slug: true,
      name: true,
      address: true,
      openTime: true,
      closeTime: true,
      courts: {
        where: visibleCourtWhere(),
        select: {
          id: true,
          sportId: true,
          sport: { select: sportSelect },
          priceRules: { select: priceRuleSelect },
        },
      },
    },
    orderBy:
      sort === "newest"
        ? [{ createdAt: "desc" }, { id: "desc" }]
        : [{ name: "asc" }, { id: "asc" }],
    take: maxCandidates + 1,
  });
  if (rows.length > maxCandidates) {
    // Không log từ khoá / tham số của người dùng
    console.warn(
      `[browse] danh sách cụm vượt ${maxCandidates} ứng viên, chỉ xét ${maxCandidates} cụm đầu`,
    );
  }
  const candidates = rows.slice(0, maxCandidates).map((v) => {
    const open = hhmmToMinutes(v.openTime);
    const close = hhmmToMinutes(v.closeTime);
    // "Giá từ" chỉ xét sân con đúng môn khi có lọc môn (BR-06)
    const relevant = sport === undefined ? v.courts : v.courts.filter((c) => c.sportId === sport);
    const fromPrice = minPriceWithinHours(
      relevant.flatMap((c) => c.priceRules),
      open,
      close,
    );
    return { venue: v, open, close, relevant, fromPrice };
  });

  // Lọc giá theo "giá từ"; cụm chưa có giá bị loại khi có lọc giá (AC-02.3)
  const hasPriceFilter = minPrice !== undefined || maxPrice !== undefined;
  let matched = candidates.filter(({ fromPrice }) => {
    if (!hasPriceFilter) return true;
    if (fromPrice === null) return false;
    if (minPrice !== undefined && fromPrice.lt(minPrice)) return false;
    if (maxPrice !== undefined && fromPrice.gt(maxPrice)) return false;
    return true;
  });

  // Lọc giờ trống: chỉ khi có cả date và time (Q4)
  let availableSlot: AvailableSlot | null = null;
  if (date !== undefined && time !== undefined) {
    const startMinute = hhmmToMinutes(time);
    const endMinute = startMinute + AVAILABILITY_FILTER_MINUTES;
    // Giờ trong ngày tối đa "24:00" (ADR-0004): time=23:30 → end "24:00" theo design 2.4.
    // Khung lọc vẫn 60 phút (vượt nửa đêm nên không cụm nào khớp).
    availableSlot = { date, start: time, end: minutesToHhmm(Math.min(endMinute, MINUTES_PER_DAY)) };
    const slotStartUtc = new Date(vietnamDayStartUtc(date).getTime() + startMinute * MINUTE_MS);
    const slotEndUtc = new Date(slotStartUtc.getTime() + AVAILABILITY_FILTER_MINUTES * MINUTE_MS);

    if (slotStartUtc.getTime() <= now.getTime()) {
      matched = []; // khung đã bắt đầu: không cụm nào khớp, không truy vấn đơn
    } else {
      const dayOfWeek = dayOfWeekOfDateString(date);
      // Sân con có thể trống (giờ mở cửa + khung giá phủ kín), chưa xét đơn
      const priced = matched.map((m) => ({
        ...m,
        courts: m.relevant
          .map((c) => ({
            id: c.id,
            rules: c.priceRules.filter((r) => r.dayOfWeek === dayOfWeek).map(toSlot),
          }))
          .filter((c) =>
            isCourtFreeFor({
              rules: c.rules,
              open: m.open,
              close: m.close,
              slotStartUtc,
              slotEndUtc,
              startMinute,
              now,
              bookings: [],
            }),
          ),
      }));
      const ids = priced.flatMap((m) => m.courts.map((c) => c.id));
      // Câu 2: đơn chưa huỷ trùng khung của các sân đó (1 câu IN, đi index court_id, start_at, end_at)
      const busy = new Set<number>();
      if (ids.length > 0) {
        const bookings = await prisma.booking.findMany({
          where: {
            courtId: { in: ids },
            status: { not: BookingStatus.CANCELLED },
            startAt: { lt: slotEndUtc },
            endAt: { gt: slotStartUtc },
          },
          select: { courtId: true, startAt: true, endAt: true },
        });
        for (const b of bookings) busy.add(b.courtId);
      }
      const keep = new Set(
        priced.filter((m) => m.courts.some((c) => !busy.has(c.id))).map((m) => m.venue.id),
      );
      matched = matched.filter((m) => keep.has(m.venue.id));
    }
  }

  const total = matched.length;
  const totalPages = Math.ceil(total / pageSize);
  // Trang vượt số trang → trả trang cuối (AC-02.6); rỗng → trang 1
  const actualPage = total === 0 ? 1 : Math.min(page, totalPages);
  const data = matched
    .slice((actualPage - 1) * pageSize, actualPage * pageSize)
    .map(({ venue, fromPrice }) => ({
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      address: venue.address,
      openTime: venue.openTime,
      closeTime: venue.closeTime,
      sports: uniqueSports(venue.courts),
      fromPrice: decimalString(fromPrice),
    }));

  return { data, meta: { page: actualPage, pageSize, total, totalPages, availableSlot } };
};

// ----- GET /api/venues/:slug (design 2.5) -----

export type PublicCourt = {
  id: number;
  name: string;
  sport: SportItem;
  fromPrice: string | null;
  priceTable: PriceGroup[];
};

export type PublicVenue = {
  id: number;
  slug: string;
  name: string;
  address: string;
  description: string | null;
  openTime: string;
  closeTime: string;
  updatedAt: Date;
  fromPrice: string | null;
  sports: SportItem[];
  courts: PublicCourt[];
};

export const getVenueBySlug = async (slug: string): Promise<{ data: PublicVenue }> => {
  const venue = await prisma.venue.findFirst({
    where: { slug, isActive: true },
    select: {
      id: true,
      slug: true,
      name: true,
      address: true,
      description: true,
      openTime: true,
      closeTime: true,
      updatedAt: true,
      courts: {
        where: visibleCourtWhere(),
        select: {
          id: true,
          name: true,
          sport: { select: sportSelect },
          priceRules: { select: priceRuleSelect },
        },
      },
    },
  });
  if (!venue) throw venueNotFound();

  const open = hhmmToMinutes(venue.openTime);
  const close = hhmmToMinutes(venue.closeTime);
  const courts = [...venue.courts].sort(byCourtOrder).map((c) => {
    const rules: RuleRow[] = c.priceRules;
    return {
      court: c,
      fromPrice: minPriceWithinHours(rules, open, close),
      priceTable: groupPriceTable(rules, open, close),
    };
  });

  return {
    data: {
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      address: venue.address,
      description: venue.description,
      openTime: venue.openTime,
      closeTime: venue.closeTime,
      updatedAt: venue.updatedAt,
      fromPrice: decimalString(minDecimal(courts.map((c) => c.fromPrice))),
      sports: uniqueSports(venue.courts),
      courts: courts.map(({ court, fromPrice, priceTable }) => ({
        id: court.id,
        name: court.name,
        sport: { id: court.sport.id, name: court.sport.name },
        fromPrice: decimalString(fromPrice),
        priceTable,
      })),
    },
  };
};

// ----- GET /api/venues/:slug/availability (design 2.6) -----

export type Availability = {
  date: string;
  slotMinutes: number;
  openTime: string;
  closeTime: string;
  generatedAt: string;
  courts: Array<{ id: number; name: string; sportId: number; cells: Cell[] }>;
};

// Ảnh chụp tại thời điểm gọi: không transaction, không khoá. Đặt sân (bước 5) kiểm tra lại dưới
// khoá dòng sân (ADR-0001).
export const getAvailability = async (
  slug: string,
  date: string,
  now: Date = new Date(),
): Promise<{ data: Availability }> => {
  const dayOfWeek = dayOfWeekOfDateString(date);
  // Câu 1: cụm + sân con hiển thị + khung giá CHỈ của thứ đó
  const venue = await prisma.venue.findFirst({
    where: { slug, isActive: true },
    select: {
      openTime: true,
      closeTime: true,
      courts: {
        where: visibleCourtWhere(),
        select: {
          id: true,
          name: true,
          sportId: true,
          sport: { select: { name: true } },
          priceRules: { where: { dayOfWeek }, select: { startTime: true, endTime: true } },
        },
      },
    },
  });
  if (!venue) throw venueNotFound();

  const open = hhmmToMinutes(venue.openTime);
  const close = hhmmToMinutes(venue.closeTime);
  const dayStartUtc = vietnamDayStartUtc(date);
  const courts = [...venue.courts].sort(byCourtOrder);

  // Câu 2: đơn còn giữ chỗ trong giờ mở cửa của ngày đó. Chỉ lấy 3 cột – không có người đặt, giá.
  const byCourt = new Map<number, BookingSpan[]>();
  if (courts.length > 0) {
    const bookings = await prisma.booking.findMany({
      where: {
        courtId: { in: courts.map((c) => c.id) },
        status: { in: HOLDING_STATUSES },
        startAt: { lt: new Date(dayStartUtc.getTime() + close * MINUTE_MS) },
        endAt: { gt: new Date(dayStartUtc.getTime() + open * MINUTE_MS) },
      },
      select: { courtId: true, startAt: true, endAt: true },
    });
    for (const b of bookings) {
      const list = byCourt.get(b.courtId) ?? [];
      list.push({ startAt: b.startAt, endAt: b.endAt });
      byCourt.set(b.courtId, list);
    }
  }

  return {
    data: {
      date,
      slotMinutes: SLOT_MINUTES,
      openTime: venue.openTime,
      closeTime: venue.closeTime,
      generatedAt: now.toISOString(),
      courts: courts.map((c) => ({
        id: c.id,
        name: c.name,
        sportId: c.sportId,
        cells: buildCourtCells({
          dayStartUtc,
          open,
          close,
          rules: c.priceRules.map(toSlot),
          bookings: byCourt.get(c.id) ?? [],
          now,
        }),
      })),
    },
  };
};

// ----- GET /api/sitemap/venues (design 2.7) -----

export const listSitemapVenues = async (): Promise<{
  data: Array<{ slug: string; updatedAt: Date }>;
}> => {
  const data = await prisma.venue.findMany({
    where: { isActive: true, courts: { some: visibleCourtWhere() } },
    select: { slug: true, updatedAt: true },
    orderBy: { slug: "asc" },
    take: MAX_SITEMAP_VENUES,
  });
  return { data };
};
