import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import type { BookingStatus } from "../../generated/prisma/enums";
import { type DemoViewer, hidesContactOf } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { logger } from "../../lib/logger";
import { maskEmail, maskPhone } from "../../lib/maskContact";
import { prisma } from "../../lib/prisma";
import { rawUtcDate } from "../../lib/rawSql";
import { viCollator } from "../../lib/courtOrder";
import { userSearchWhere } from "../people/people.view";
import { type StaffActor, venueScopeWhere } from "../staff/staff.scope";
import { todayRange } from "../staff/staff.view";
import {
  type MatchedBy,
  type ParsedQuery,
  foldVi,
  matchedByOf,
  parseQuery,
} from "./quickSearch.parse";

// Tìm nhanh cho khung Ctrl+K (design ux-power 2.10). Chỉ đọc, không transaction, không khoá.
// Phạm vi lấy từ `actor` (req.user) + DB, KHÔNG từ client: người gọi chỉ gửi `q`.
// Số câu SQL cố định, không phụ thuộc số kết quả (không N+1):
//   ADMIN  ≤ 4 (đơn theo mã – 1 câu JOIN, khách, nhân viên, cụm) + 1 câu loadDemoViewer khi bật demo
//   STAFF  2 (cụm được gán, đơn hôm nay) + 1 câu loadDemoViewer khi bật demo
// Mỗi nhóm lấy GROUP_TAKE + 1 dòng để biết hasMore.

export const GROUP_SIZE = 5;
const GROUP_TAKE = GROUP_SIZE + 1;
const VENUE_SCAN_LIMIT = 500; // số cụm tối đa đọc để lọc bỏ dấu trong bộ nhớ (TL-8)

export type Group<T> = { items: T[]; hasMore: boolean };

export type QuickBookingItem = {
  id: number;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  courtName: string;
  venue: { id: number; slug: string; name: string };
  customerName: string;
  matchedBy: "code" | "name" | "phone";
  // Chỉ nhánh Nhân viên (lịch nhân viên vốn hiện SĐT); đã che nếu người xem là demo
  customerPhone?: string | null;
};

export type QuickPersonItem = {
  id: number;
  name: string;
  phone: string | null;
  // Chỉ khác null khi khớp theo email (matchedBy = "email")
  email: string | null;
  isActive: boolean;
  masked: boolean;
  matchedBy: MatchedBy;
};

export type QuickVenueItem = { id: number; slug: string; name: string; isActive: boolean };

export type QuickSearchResult = {
  data: {
    bookings: Group<QuickBookingItem>;
    customers: Group<QuickPersonItem> | null;
    staff: Group<QuickPersonItem> | null;
    venues: Group<QuickVenueItem>;
  };
  meta: { serverTime: string };
};

const group = <T>(rows: T[]): Group<T> => ({
  items: rows.slice(0, GROUP_SIZE),
  hasMore: rows.length > GROUP_SIZE,
});

type RawBooking = {
  id: number;
  userId: number;
  status: BookingStatus;
  startAt: Date | string;
  endAt: Date | string;
  courtName: string;
  venueId: number;
  venueSlug: string;
  venueName: string;
  customerName: string;
  customerPhone: string | null;
};

const BOOKING_COLUMNS = Prisma.sql`b.id, b.user_id AS userId, b.status, b.start_at AS startAt,
  b.end_at AS endAt, c.name AS courtName, v.id AS venueId, v.slug AS venueSlug, v.name AS venueName,
  u.name AS customerName, u.phone AS customerPhone`;

const BOOKING_JOINS = Prisma.sql`FROM bookings b
  JOIN courts c ON c.id = b.court_id
  JOIN venues v ON v.id = c.venue_id
  JOIN users u ON u.id = b.user_id`;

// Giá trị giờ không đọc được (không xảy ra với cột DATETIME hợp lệ): ghi log cảnh báo và trả epoch
// thay vì để `.toISOString()` ném RangeError làm cả khung tìm nhanh lỗi 500.
const toIso = (value: Date | string): string => {
  const d = rawUtcDate(value);
  if (d === null || Number.isNaN(d.getTime())) {
    logger.warn("[quick-search] không đọc được giờ của một đơn, dùng mốc 0");
    return new Date(0).toISOString();
  }
  return d.toISOString();
};

const toBookingItem = (
  r: RawBooking,
  matchedBy: QuickBookingItem["matchedBy"],
  viewer: DemoViewer | null,
): QuickBookingItem => ({
  id: Number(r.id),
  status: r.status,
  startAt: toIso(r.startAt),
  endAt: toIso(r.endAt),
  courtName: r.courtName,
  venue: { id: Number(r.venueId), slug: r.venueSlug, name: r.venueName },
  customerName: r.customerName,
  matchedBy,
  ...(viewer
    ? {
        customerPhone: hidesContactOf(viewer, Number(r.userId))
          ? maskPhone(r.customerPhone)
          : r.customerPhone,
      }
    : {}),
});

// ----- Khách / nhân viên (ADMIN) -----

type PersonRow = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
};

const searchPeople = async (
  role: Role,
  parsed: ParsedQuery,
  q: string,
  viewer: DemoViewer,
): Promise<Group<QuickPersonItem>> => {
  // Cùng quy tắc `q` + che liên hệ demo với /api/admin/customers và /api/admin/staff (C-1)
  const rows: PersonRow[] = await prisma.user.findMany({
    where: { AND: [{ role }, userSearchWhere(q, viewer)] },
    select: { id: true, name: true, email: true, phone: true, isActive: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: GROUP_TAKE,
  });
  const g = group(rows);
  return {
    hasMore: g.hasMore,
    items: g.items.map((r) => {
      const masked = hidesContactOf(viewer, r.id);
      // Dòng bị che (demo xem tài khoản thật): chỉ khớp được theo tên (userSearchWhere), nên KHÔNG so
      // với SĐT / email thật – tránh `matchedBy` thành phép dò liên hệ (review bảo mật tự động)
      const matchedBy = masked ? "name" : matchedByOf(r, parsed, q);
      return {
        id: r.id,
        name: r.name,
        phone: masked ? maskPhone(r.phone) : r.phone,
        email: matchedBy === "email" ? (masked ? maskEmail(r.email) : r.email) : null,
        isActive: r.isActive,
        masked,
        matchedBy,
      };
    }),
  };
};

// ----- Cụm sân: lọc bỏ dấu trong bộ nhớ (TL-8) -----

const filterVenues = (venues: QuickVenueItem[], fold: string): Group<QuickVenueItem> => {
  const matched = venues
    .filter((v) => foldVi(v.name).includes(fold))
    .sort((a, b) => viCollator.compare(a.name, b.name) || a.id - b.id);
  return group(matched.slice(0, GROUP_TAKE));
};

const VENUE_SELECT = { id: true, slug: true, name: true, isActive: true } as const;

// ----- ADMIN -----

const searchAsAdmin = async (
  parsed: ParsedQuery,
  q: string,
  viewer: DemoViewer,
): Promise<QuickSearchResult["data"]> => {
  const [bookings, customers, staff, venues] = await Promise.all([
    // Đơn chỉ tìm theo mã (khoá chính), mọi trạng thái; chữ thường không trả đơn (BR-02)
    parsed.code === null
      ? Promise.resolve<RawBooking[]>([])
      : prisma.$queryRaw<RawBooking[]>`SELECT ${BOOKING_COLUMNS} ${BOOKING_JOINS}
          WHERE b.id = ${parsed.code} LIMIT ${GROUP_TAKE}`,
    searchPeople(Role.CUSTOMER, parsed, q, viewer),
    searchPeople(Role.STAFF, parsed, q, viewer),
    prisma.venue.findMany({
      select: VENUE_SELECT,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: VENUE_SCAN_LIMIT,
    }),
  ]);
  if (venues.length >= VENUE_SCAN_LIMIT) {
    logger.warn(`[quick-search] số cụm đạt ${VENUE_SCAN_LIMIT}, có thể thiếu kết quả`);
  }
  return {
    bookings: group(bookings.map((r) => toBookingItem(r, "code", null))),
    customers,
    staff,
    venues: filterVenues(venues, parsed.fold),
  };
};

// ----- STAFF -----

const staffBookingCondition = (parsed: ParsedQuery, viewer: DemoViewer): Prisma.Sql => {
  const like = `%${parsed.text}%`;
  // ESCAPE khai báo rõ: trong template JS `\\\\` thành `\\` trong SQL, MySQL đọc là một dấu gạch ngược
  const or: Prisma.Sql[] = [Prisma.sql`u.name LIKE ${like} ESCAPE '\\\\'`];
  if (parsed.code !== null) or.push(Prisma.sql`b.id = ${parsed.code}`);
  // SĐT khách (không bao giờ email). Người xem demo: chỉ khớp tài khoản seed (chống dò SĐT đã che)
  if (parsed.phoneDigits !== null) {
    const phone = Prisma.sql`u.phone LIKE ${`%${parsed.phoneDigits}%`} ESCAPE '\\\\'`;
    if (!viewer.isDemo) or.push(phone);
    else if (viewer.seedUserIds.size > 0) {
      or.push(Prisma.sql`(u.id IN (${Prisma.join([...viewer.seedUserIds])}) AND ${phone})`);
    }
  }
  return Prisma.sql`(${Prisma.join(or, " OR ")})`;
};

// Khi q là mã đơn: đơn khớp đúng mã luôn đứng đầu, không bị LIMIT cắt khi SĐT khớp nhiều đơn (TB-1)
const staffOrderBy = (parsed: ParsedQuery): Prisma.Sql =>
  parsed.code === null
    ? Prisma.sql`b.start_at ASC, b.id ASC`
    : Prisma.sql`(b.id = ${parsed.code}) DESC, b.start_at ASC, b.id ASC`;

const matchedByOfBooking = (
  r: RawBooking,
  parsed: ParsedQuery,
  viewer: DemoViewer,
): QuickBookingItem["matchedBy"] => {
  if (parsed.code === Number(r.id)) return "code";
  if (foldVi(r.customerName).includes(parsed.fold)) return "name";
  const phoneVisible = !viewer.isDemo || viewer.seedUserIds.has(Number(r.userId));
  if (
    phoneVisible &&
    parsed.phoneDigits !== null &&
    r.customerPhone?.includes(parsed.phoneDigits)
  ) {
    return "phone";
  }
  return "name";
};

const searchAsStaff = async (
  actor: StaffActor,
  parsed: ParsedQuery,
  viewer: DemoViewer,
  now: Date,
): Promise<QuickSearchResult["data"]> => {
  const { from, to } = todayRange(now);
  const [venues, bookings] = await Promise.all([
    // Cụm được gán, đọc MỖI request (ADR-0011); cụm vừa gỡ biến mất ngay
    prisma.venue.findMany({
      where: venueScopeWhere({ userId: actor.userId, role: Role.STAFF }),
      select: VENUE_SELECT,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: VENUE_SCAN_LIMIT,
    }),
    // Đơn hôm nay (ngày VN), chưa huỷ, thuộc cụm được gán – điều kiện cụm nằm NGAY trong câu đọc đơn
    prisma.$queryRaw<RawBooking[]>`SELECT ${BOOKING_COLUMNS} ${BOOKING_JOINS}
      WHERE b.start_at >= ${from} AND b.start_at < ${to} AND b.status <> 'CANCELLED'
        AND v.id IN (SELECT sv.venue_id FROM staff_venues sv WHERE sv.user_id = ${actor.userId})
        AND ${staffBookingCondition(parsed, viewer)}
      ORDER BY ${staffOrderBy(parsed)} LIMIT ${GROUP_TAKE}`,
  ]);
  if (venues.length >= VENUE_SCAN_LIMIT) {
    logger.warn(
      `[quick-search] số cụm của nhân viên đạt ${VENUE_SCAN_LIMIT}, có thể thiếu kết quả`,
    );
  }
  return {
    bookings: group(
      bookings.map((r) => toBookingItem(r, matchedByOfBooking(r, parsed, viewer), viewer)),
    ),
    customers: null,
    staff: null,
    venues: filterVenues(venues, parsed.fold),
  };
};

// ----- Điểm vào -----

const countOf = (g: Group<unknown> | null): number => g?.items.length ?? 0;

export const quickSearch = async (
  actor: StaffActor,
  q: string,
  now: Date = new Date(),
): Promise<QuickSearchResult> => {
  const started = performance.now();
  const parsed = parseQuery(q);
  const viewer = await loadDemoViewer(actor.userId);
  const data =
    actor.role === Role.ADMIN
      ? await searchAsAdmin(parsed, q, viewer)
      : await searchAsStaff(actor, parsed, viewer, now);
  // KHÔNG log chuỗi tìm (có thể là SĐT / email) hay kết quả: chỉ vai trò, độ dài, loại, số dòng mỗi nhóm
  logger.info(
    `[quick-search] role=${actor.role} len=${q.length} kinds=${parsed.kinds.join(",")} ` +
      `groups=b${countOf(data.bookings)},c${countOf(data.customers)},s${countOf(data.staff)},v${countOf(data.venues)} ` +
      `ms=${Math.round(performance.now() - started)}`,
  );
  return { data, meta: { serverTime: now.toISOString() } };
};
