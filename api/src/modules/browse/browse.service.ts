import type { Prisma } from "../../generated/prisma/client";
import { HOLDING_STATUSES } from "../../lib/bookingStatus";
import { courtNotFound, venueNotFound } from "../../lib/errors";
import { escapeLike } from "../../lib/like";
import { byCourtOrder, viCollator } from "../../lib/courtOrder";
import { clampPage } from "../../lib/pagination";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import {
  type VenueImages,
  emptyVenueImages,
  resolveVenueImages,
} from "../../lib/venueImages.reader";
import {
  MINUTES_PER_DAY,
  MINUTE_MS,
  dayOfWeekOfDateString,
  hhmmToMinutes,
  vietnamDayStartUtc,
  vietnamDateString,
  minutesToHhmm,
} from "../../utils/time";
import { toSlot } from "../pricing/pricing.calc";
import {
  type BookingSpan,
  type Cell,
  type PriceGroup,
  type RuleRow,
  SLOT_MINUTES,
  TONIGHT_END,
  TONIGHT_START,
  buildCourtCells,
  countFreeCourtsTonight,
  groupPriceTable,
  isCourtFreeFor,
  minPriceWithinHours,
  tonightStarts,
} from "./browse.calc";
import type { ListVenuesQuery } from "./browse.schema";

// Tra cứu công khai (design venue-browse 2): chỉ đọc, không cần đăng nhập, mọi vai trò nhận cùng
// dữ liệu. Chỉ `select` cột công khai: không trả isActive, createdAt, thông tin người đặt (BR-10).
// Mỗi hàm nhận `now` để test cố định "bây giờ".

// Trần số cụm nạp vào bộ nhớ khi có lọc giá / giờ trống (lọc làm trong bộ nhớ, mục 5.1).
export const MAX_BROWSE_CANDIDATES = 500;
// Khung kiểm tra "còn trống" ở danh sách cụm (Q4): 60 phút bắt đầu từ `time`.
export const AVAILABILITY_FILTER_MINUTES = 60;
// Số cụm tối đa trong sitemap
export const MAX_SITEMAP_VENUES = 5000;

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

const uniqueSports = (courts: Array<{ sport: SportItem }>): SportItem[] => {
  const map = new Map<number, SportItem>();
  for (const c of courts) map.set(c.sport.id, { id: c.sport.id, name: c.sport.name });
  return [...map.values()].sort((a, b) => viCollator.compare(a.name, b.name) || a.id - b.id);
};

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

// coverImage / gallery: key thư viện ảnh (web ghép /venues/<key>.webp) hoặc object ảnh tải lên có url (media-upload)
export type VenueCard = {
  id: number;
  slug: string;
  name: string;
  address: string;
  openTime: string;
  closeTime: string;
  sports: SportItem[];
  fromPrice: string | null;
  // Số sân con trống tối nay (17:00–22:00 giờ VN); null khi không còn khoảng 60 phút nào
  freeCourtsTonight: number | null;
} & VenueImages;

export type AvailableSlot = { date: string; start: string; end: string };

export type VenueList = {
  data: VenueCard[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    availableSlot: AvailableSlot | null;
    // true khi có lọc giá / giờ trống mà số cụm khớp q + môn vượt trần ứng viên: kết quả chỉ xét
    // MAX_BROWSE_CANDIDATES cụm đầu theo thứ tự sắp xếp (design 2.4, 5.1).
    truncated: boolean;
  };
};

type ListOptions = { now?: Date; maxCandidates?: number };

// Câu 1 dùng chung cho cả 2 nhánh: cột công khai + sân con hiển thị + bảng giá.
const listVenueSelect = {
  id: true,
  slug: true,
  name: true,
  address: true,
  openTime: true,
  closeTime: true,
  coverImage: true,
  gallery: true,
  courts: {
    where: visibleCourtWhere(),
    select: {
      id: true,
      sportId: true,
      sport: { select: sportSelect },
      priceRules: { select: priceRuleSelect },
    },
  },
} as const satisfies Prisma.VenueSelect;

type ListVenueRow = Prisma.VenueGetPayload<{ select: typeof listVenueSelect }>;

export type Candidate = {
  venue: ListVenueRow;
  open: number;
  close: number;
  // Sân con đúng môn khi có lọc môn, ngược lại mọi sân con hiển thị
  relevant: ListVenueRow["courts"];
  fromPrice: Prisma.Decimal | null;
};

const toCandidate = (venue: ListVenueRow, sport: number | undefined): Candidate => {
  const open = hhmmToMinutes(venue.openTime);
  const close = hhmmToMinutes(venue.closeTime);
  // "Giá từ" chỉ xét sân con đúng môn khi có lọc môn (BR-06)
  const relevant =
    sport === undefined ? venue.courts : venue.courts.filter((c) => c.sportId === sport);
  const fromPrice = minPriceWithinHours(
    relevant.flatMap((c) => c.priceRules),
    open,
    close,
  );
  return { venue, open, close, relevant, fromPrice };
};

const toVenueCard = (
  { venue, fromPrice }: Candidate,
  freeCourtsTonight: number | null,
  images: VenueImages,
): VenueCard => ({
  id: venue.id,
  slug: venue.slug,
  name: venue.name,
  address: venue.address,
  openTime: venue.openTime,
  closeTime: venue.closeTime,
  sports: uniqueSports(venue.courts),
  fromPrice: decimalString(fromPrice),
  freeCourtsTonight,
  ...images,
});

// Số sân trống tối nay cho các cụm của một trang kết quả. Đúng 1 câu bookings cho mọi sân con của
// mọi cụm (index court_id, start_at, end_at); không có cụm nào còn khung tối nay thì không truy vấn.
export const tonightCounts = async (
  candidates: Candidate[],
  now: Date,
): Promise<Map<number, number | null>> => {
  const today = vietnamDateString(now);
  const dayStartUtc = vietnamDayStartUtc(today);
  const dayOfWeek = dayOfWeekOfDateString(today);
  const nowMinute = Math.floor((now.getTime() - dayStartUtc.getTime()) / MINUTE_MS);
  // Khung giá hôm nay đã nạp sẵn cùng cụm (không thêm câu truy vấn)
  const plans = candidates.map((m) => ({
    venueId: m.venue.id,
    courts: m.relevant.map((c) => ({
      id: c.id,
      rules: c.priceRules.filter((r) => r.dayOfWeek === dayOfWeek).map(toSlot),
    })),
    starts: tonightStarts(m.open, m.close, nowMinute),
  }));
  const ids = plans.filter((p) => p.starts.length > 0).flatMap((p) => p.courts.map((c) => c.id));
  const bookingsByCourt = new Map<number, BookingSpan[]>();
  if (ids.length > 0) {
    const bookings = await prisma.booking.findMany({
      where: {
        courtId: { in: ids },
        status: { in: HOLDING_STATUSES },
        startAt: { lt: new Date(dayStartUtc.getTime() + TONIGHT_END * MINUTE_MS) },
        endAt: { gt: new Date(dayStartUtc.getTime() + TONIGHT_START * MINUTE_MS) },
      },
      select: { courtId: true, startAt: true, endAt: true },
    });
    for (const b of bookings) {
      const list = bookingsByCourt.get(b.courtId) ?? [];
      list.push({ startAt: b.startAt, endAt: b.endAt });
      bookingsByCourt.set(b.courtId, list);
    }
  }
  return new Map(
    plans.map((p) => [
      p.venueId,
      countFreeCourtsTonight({
        courts: p.courts,
        starts: p.starts,
        dayStartUtc,
        bookingsByCourt,
      }),
    ]),
  );
};

const toVenueCards = async (candidates: Candidate[], now: Date): Promise<VenueCard[]> => {
  const [counts, images] = await Promise.all([
    tonightCounts(candidates, now),
    // Ảnh tải lên (media-upload): thêm MỘT câu cho cả trang, chỉ khi có ảnh "m:<id>"
    resolveVenueImages(candidates.map((m) => m.venue)),
  ]);
  return candidates.map((m) =>
    toVenueCard(m, counts.get(m.venue.id) ?? null, images.get(m.venue.id) ?? emptyVenueImages()),
  );
};

// Lọc giá theo "giá từ"; cụm chưa có giá bị loại khi có lọc giá (AC-02.3). Giữ thứ tự.
export const filterByPrice = (
  candidates: Candidate[],
  minPrice: number | undefined,
  maxPrice: number | undefined,
): Candidate[] => {
  if (minPrice === undefined && maxPrice === undefined) return candidates;
  return candidates.filter(({ fromPrice }) => {
    if (fromPrice === null) return false;
    if (minPrice !== undefined && fromPrice.lt(minPrice)) return false;
    if (maxPrice !== undefined && fromPrice.gt(maxPrice)) return false;
    return true;
  });
};

// Lọc giờ trống (Q4): giữ cụm có ít nhất 1 sân con đúng môn trống trọn khung 60 phút từ `time`.
// Tối đa 1 câu bookings (IN theo lô). Giữ thứ tự `candidates`.
export const filterByAvailability = async (
  candidates: Candidate[],
  date: string,
  time: string,
  now: Date,
): Promise<{ matched: Candidate[]; availableSlot: AvailableSlot }> => {
  const startMinute = hhmmToMinutes(time);
  const endMinute = startMinute + AVAILABILITY_FILTER_MINUTES;
  // Giờ trong ngày tối đa "24:00" (ADR-0004): time=23:30 → end "24:00" theo design 2.4.
  // Khung lọc vẫn 60 phút (vượt nửa đêm nên không cụm nào khớp).
  const availableSlot: AvailableSlot = {
    date,
    start: time,
    end: minutesToHhmm(Math.min(endMinute, MINUTES_PER_DAY)),
  };
  const slotStartUtc = new Date(vietnamDayStartUtc(date).getTime() + startMinute * MINUTE_MS);
  const slotEndUtc = new Date(slotStartUtc.getTime() + AVAILABILITY_FILTER_MINUTES * MINUTE_MS);

  // Khung đã bắt đầu: không cụm nào khớp, không truy vấn đơn
  if (slotStartUtc.getTime() <= now.getTime()) return { matched: [], availableSlot };

  const dayOfWeek = dayOfWeekOfDateString(date);
  // Sân con có thể trống (giờ mở cửa + khung giá phủ kín), chưa xét đơn
  const priced = candidates.map((m) => ({
    venueId: m.venue.id,
    courtIds: m.relevant
      .filter((c) =>
        isCourtFreeFor({
          rules: c.priceRules.filter((r) => r.dayOfWeek === dayOfWeek).map(toSlot),
          open: m.open,
          close: m.close,
          slotStartUtc,
          slotEndUtc,
          startMinute,
          now,
          // Cố ý chưa xét đơn ở bước này: đơn của mọi sân nạp gộp bằng 1 câu IN ngay dưới (tránh
          // N+1), sân có đơn trùng bị loại qua tập `busy`.
          bookings: [],
        }),
      )
      .map((c) => c.id),
  }));
  const ids = priced.flatMap((m) => m.courtIds);
  // Câu 2: đơn còn giữ chỗ trùng khung của các sân đó (đi index court_id, start_at, end_at)
  const busy = new Set<number>();
  if (ids.length > 0) {
    const bookings = await prisma.booking.findMany({
      where: {
        courtId: { in: ids },
        status: { in: HOLDING_STATUSES },
        startAt: { lt: slotEndUtc },
        endAt: { gt: slotStartUtc },
      },
      select: { courtId: true, startAt: true, endAt: true },
    });
    for (const b of bookings) busy.add(b.courtId);
  }
  const keep = new Set(
    priced.filter((m) => m.courtIds.some((id) => !busy.has(id))).map((m) => m.venueId),
  );
  return { matched: candidates.filter((m) => keep.has(m.venue.id)), availableSlot };
};

export const listVenues = async (
  query: ListVenuesQuery,
  { now = new Date(), maxCandidates = MAX_BROWSE_CANDIDATES }: ListOptions = {},
): Promise<VenueList> => {
  const { sport, q, minPrice, maxPrice, date, time, page, pageSize, sort } = query;

  // Cụm hiển thị: có ≥ 1 sân con hiển thị (đúng môn nếu lọc), khớp từ khoá
  const where: Prisma.VenueWhereInput = {
    isActive: true,
    courts: { some: visibleCourtWhere(sport) },
  };
  if (q) {
    const pattern = escapeLike(q);
    where.OR = [{ name: { contains: pattern } }, { address: { contains: pattern } }];
  }
  const orderBy: Prisma.VenueOrderByWithRelationInput[] =
    sort === "newest" ? [{ createdAt: "desc" }, { id: "desc" }] : [{ name: "asc" }, { id: "asc" }];

  const hasPriceFilter = minPrice !== undefined || maxPrice !== undefined;
  const hasTimeFilter = date !== undefined && time !== undefined;

  // Không lọc giá / giờ trống: đếm + phân trang ngay trong DB, chỉ nạp đúng 1 trang (TH-2, TH-3)
  if (!hasPriceFilter && !hasTimeFilter) {
    const total = await prisma.venue.count({ where });
    const { totalPages, actualPage } = clampPage(page, total, pageSize);
    const rows =
      total === 0
        ? []
        : await prisma.venue.findMany({
            where,
            select: listVenueSelect,
            orderBy,
            skip: (actualPage - 1) * pageSize,
            take: pageSize,
          });
    return {
      data: await toVenueCards(
        rows.map((v) => toCandidate(v, sport)),
        now,
      ),
      meta: {
        page: actualPage,
        pageSize,
        total,
        totalPages,
        availableSlot: null,
        truncated: false,
      },
    };
  }

  // Có lọc: "giá từ" và giờ trống tính trong bộ nhớ trên tối đa maxCandidates cụm (mục 5.1).
  // Prisma nạp quan hệ bằng câu IN theo lô, số câu không tăng theo số cụm.
  const rows = await prisma.venue.findMany({
    where,
    select: listVenueSelect,
    orderBy,
    take: maxCandidates + 1,
  });
  const truncated = rows.length > maxCandidates;
  if (truncated) {
    // Không log từ khoá / tham số của người dùng
    logger.warn(
      `[browse] danh sách cụm vượt ${maxCandidates} ứng viên, chỉ xét ${maxCandidates} cụm đầu`,
    );
  }
  const candidates = rows.slice(0, maxCandidates).map((v) => toCandidate(v, sport));

  let matched = filterByPrice(candidates, minPrice, maxPrice);
  let availableSlot: AvailableSlot | null = null;
  if (hasTimeFilter) {
    ({ matched, availableSlot } = await filterByAvailability(matched, date, time, now));
  }

  const total = matched.length;
  const { totalPages, actualPage } = clampPage(page, total, pageSize);
  const data = await toVenueCards(
    matched.slice((actualPage - 1) * pageSize, actualPage * pageSize),
    now,
  );

  return {
    data,
    meta: { page: actualPage, pageSize, total, totalPages, availableSlot, truncated },
  };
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
} & VenueImages;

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
      coverImage: true,
      gallery: true,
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
  const images = await resolveVenueImages([venue]);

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
      ...(images.get(venue.id) ?? emptyVenueImages()),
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

// Id cụm đang hoạt động theo slug, hoặc null: luồng SSE công khai của lưới (đúng 1 câu đọc)
export const findActiveVenueId = async (slug: string): Promise<number | null> => {
  const venue = await prisma.venue.findFirst({
    where: { slug, isActive: true },
    select: { id: true },
  });
  return venue?.id ?? null;
};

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

// ----- GET /api/courts/:id/booking-context (design booking 2.5) -----

export type BookingContext = {
  courtId: number;
  venue: {
    id: number;
    slug: string;
    name: string;
    address: string;
    openTime: string;
    closeTime: string;
  };
  courts: Array<{ id: number; name: string; sport: SportItem }>;
};

// Trang đặt sân chỉ có `courtId` (link của lưới giờ): trả cụm + các sân con hiển thị cùng cụm
// (US-01, Q14). Một câu truy vấn. Không có / sân, cụm hoặc môn ngừng → cùng 404 COURT_NOT_FOUND:
// giao diện chỉ cần một trạng thái "Không tìm thấy sân để đặt". Chỉ cột công khai (không isActive,
// không đơn, không giá).
export const getBookingContext = async (courtId: number): Promise<{ data: BookingContext }> => {
  const court = await prisma.court.findFirst({
    where: { id: courtId, ...visibleCourtWhere(), venue: { isActive: true } },
    select: {
      id: true,
      venue: {
        select: {
          id: true,
          slug: true,
          name: true,
          address: true,
          openTime: true,
          closeTime: true,
          courts: {
            where: visibleCourtWhere(),
            select: { id: true, name: true, sport: { select: sportSelect } },
          },
        },
      },
    },
  });
  if (!court) throw courtNotFound();

  const { courts, ...venue } = court.venue;
  return {
    data: {
      courtId: court.id,
      venue,
      courts: [...courts].sort(byCourtOrder),
    },
  };
};
