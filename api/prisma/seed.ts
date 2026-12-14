// Dữ liệu mẫu cho dev và demo. Chạy: cd api && npm run db:seed
// Chạy lại nhiều lần vẫn an toàn (upsert theo khoá duy nhất, không tạo trùng).
import { deleteBookings } from "./seedCleanup";
import bcrypt from "bcryptjs";
import { Prisma } from "../src/generated/prisma/client";
import {
  BookingMoveKind,
  BookingStatus,
  CancelActor,
  SessionRevokeReason,
} from "../src/generated/prisma/enums";
// Dùng chung PrismaClient (đã cấu hình driver adapter) với ứng dụng
import { prisma } from "../src/lib/prisma";
import { SEED_ACCOUNT_EMAILS } from "../src/lib/seedAccounts";
import { type PricedSlot, calcPriceFromRules, toSlot } from "../src/modules/pricing/pricing.calc";
import { buildOccurrences, seriesShape } from "../src/modules/recurring/recurring.rules";
import {
  addDaysToDateString,
  dayOfWeekOfDateString,
  MINUTE_MS,
  hhmmToMinutes,
  toDbDate,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../src/utils/time";
import {
  SEED_CHECKED_IN_BEFORE_MINUTES,
  STAFF_TODAY_PLANS,
  STAFF_TODAY_SERIES,
  type StaffTodayPlan,
  assertSeedDuration,
  ceilToSlot,
  nextTodaySlot,
  planStart,
  todaySlotProblem,
} from "./seedBookings";
import { seedChat } from "./seedChat";
import { planVenueExpenses } from "./seedExpenses";
import { seedPolicy } from "./seedPolicy";
import { seedVenueImagesFor } from "./seedVenueImages";
import { taskSeedRows } from "./seedTasks";
import { DEMO_PASSWORD, SEED_USERS, seedPasswordOf, unlistedSeedEmails } from "./seedUsers";
import { assertFullCoverage, type PriceTable, priceRulesFor, withPriceGap } from "./seedPrices";
import {
  type DashboardSeedCourt,
  dashboardSeedRange,
  planDashboardBookings,
  seedOfDate,
  seededRng,
  toCreateMany,
} from "./seedDashboard";

// Giờ Việt Nam (UTC+7) → Date UTC. dayOffset tính từ hôm nay theo lịch Việt Nam.
const vnTime = (dayOffset: number, hour: number, minute = 0): Date => {
  const vnNow = new Date(Date.now() + 7 * 60 * 60_000);
  return new Date(
    Date.UTC(
      vnNow.getUTCFullYear(),
      vnNow.getUTCMonth(),
      vnNow.getUTCDate() + dayOffset,
      hour - 7,
      minute,
    ),
  );
};

type SeedCourt = {
  name: string;
  sport: "Bóng đá mini" | "Pickleball" | "Cầu lông";
  price: PriceTable;
  isActive?: boolean;
  // Cố ý thiếu giá trong khoảng này mọi ngày (demo ô "Nghỉ" trên lưới giờ, venue-browse Q15)
  priceGap?: { start: string; end: string };
};
type SeedVenue = {
  name: string;
  slug: string;
  address: string;
  description: string;
  openTime?: string;
  closeTime?: string;
  isActive?: boolean;
  courts: SeedCourt[];
};

// Giá đơn theo bảng giá hiện hành của sân (calcPriceFromRules, ADR-0005); null khi thiếu giá.
const priceOf = async (courtId: number, startAt: Date, endAt: Date) => {
  const { dayOfWeek, minuteOfDay } = toVietnamParts(startAt);
  const rules = await prisma.priceRule.findMany({ where: { courtId, dayOfWeek } });
  const minutes = Math.round((endAt.getTime() - startAt.getTime()) / 60_000);
  return calcPriceFromRules(rules.map(toSlot), minuteOfDay, minuteOfDay + minutes);
};

// Có đơn chưa huỷ nào trùng giờ trên sân này không (quy tắc overlaps, ADR-0001)
const hasOverlap = async (courtId: number, startAt: Date, endAt: Date) =>
  (await prisma.booking.count({
    where: {
      courtId,
      status: { not: BookingStatus.CANCELLED },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
  })) > 0;

// Đơn "hôm nay" của khach2 trên sân Pickleball đầu tiên (theo tên, kiểu số) của CLB Pickleball
// Sao Mai, ở khung trống kế tiếp (nextTodaySlot). null khi hôm nay không còn khung hợp lệ / trùng.
async function planTodayBooking(
  userId: number,
  now: Date,
): Promise<Prisma.BookingCreateManyInput | null> {
  const today = vietnamDateString(now);
  const saoMai = await prisma.venue.findUniqueOrThrow({
    where: { slug: "clb-pickleball-sao-mai" },
    select: {
      openTime: true,
      closeTime: true,
      courts: {
        where: { isActive: true, sport: { name: "Pickleball" } },
        select: { id: true, name: true },
      },
    },
  });
  const collator = new Intl.Collator("vi", { numeric: true });
  const first = [...saoMai.courts].sort((a, b) => collator.compare(a.name, b.name))[0];
  if (!first) throw new Error("Seed: CLB Pickleball Sao Mai không có sân Pickleball");
  const todayRules = await prisma.priceRule.findMany({
    where: { courtId: first.id, dayOfWeek: dayOfWeekOfDateString(today) },
  });
  const slot = nextTodaySlot(now, saoMai, todayRules.map(toSlot));
  if (!slot.ok) {
    console.log(`Bỏ đơn hôm nay: ${slot.reason}`);
    return null;
  }
  if (await hasOverlap(first.id, slot.startAt, slot.endAt)) {
    console.log("Bỏ đơn hôm nay: trùng giờ đơn khác");
    return null;
  }
  return {
    userId,
    courtId: first.id,
    startAt: slot.startAt,
    endAt: slot.endAt,
    totalPrice: slot.totalPrice,
    status: BookingStatus.CONFIRMED,
  };
}

// Cụm của staff@demo.local (staff-schedule TL-4): chỉ 3 cụm, để demo "không được phân công" với
// Bình Minh (AC-02.2) và ô chọn gọn. Mỗi lần seed xoá các dòng staff_venues khác của staff.
const STAFF_VENUE_SLUGS: readonly string[] = [
  "san-the-thao-anh-duong",
  "clb-pickleball-sao-mai",
  "san-cau-long-dem-xanh",
];

const venueHoursOf = (courtKey: string) =>
  prisma.venue.findUniqueOrThrow({
    where: { slug: courtKey.split("/")[0] ?? "" },
    select: { openTime: true, closeTime: true },
  });

// utils/time không có hằng số tuần; đơn mẫu cộng / trừ đúng 7 × 24 giờ (VN không đổi giờ mùa hè)
const WEEK_MS = 7 * 24 * 60 * MINUTE_MS;

const checkedInAtFor = (startAt: Date) =>
  new Date(startAt.getTime() - SEED_CHECKED_IN_BEFORE_MINUTES * 60_000);

// Ngữ cảnh chung của đơn "hôm nay" cho lịch nhân viên
type TodayContext = {
  userId: number;
  staffId: number;
  courtIds: Record<string, number>;
  now: Date;
  today: string; // ngày VN yyyy-MM-dd của `now`
  t0: Date; // mốc 30 phút kế tiếp của `now`
};

const courtIdOf = (ctx: TodayContext, courtKey: string): number => {
  const courtId = ctx.courtIds[courtKey];
  if (courtId === undefined) throw new Error(`Seed: thiếu sân ${courtKey}`);
  return courtId;
};

// Một đơn "hôm nay" theo kế hoạch. Trả lý do bỏ (ngoài giờ mở cửa / qua ngày / trùng giờ / thiếu
// giá) hoặc null khi đã tạo. Tạo NGAY để đơn sau thấy đơn trước khi kiểm trùng.
async function seedTodayPlan(ctx: TodayContext, p: StaffTodayPlan): Promise<string | null> {
  const courtId = courtIdOf(ctx, p.court);
  const startAt = planStart(ctx.t0, p.offset);
  const endAt = planStart(ctx.t0, p.offset + p.minutes);
  assertSeedDuration(`khach2 hôm nay ${p.label}`, startAt, endAt);
  let problem = todaySlotProblem(ctx.today, startAt, endAt, await venueHoursOf(p.court));
  if (!problem && p.status !== "CANCELLED" && (await hasOverlap(courtId, startAt, endAt))) {
    problem = "trùng giờ đơn khác";
  }
  const totalPrice = problem ? null : await priceOf(courtId, startAt, endAt);
  if (problem || !totalPrice) return `${p.label} (${p.court}): ${problem ?? "khung chưa có giá"}`;

  const cancelled = p.status === "CANCELLED";
  const checkedIn = p.status === "CHECKED_IN";
  await prisma.booking.create({
    data: {
      userId: ctx.userId,
      courtId,
      startAt,
      endAt,
      totalPrice,
      status: BookingStatus[p.status],
      cancelledAt: cancelled ? ctx.now : null,
      cancelledBy: cancelled ? CancelActor.CUSTOMER : null,
      checkedInAt: checkedIn ? checkedInAtFor(startAt) : null,
      checkedInById: checkedIn ? ctx.staffId : null,
    },
  });
  return null;
}

// Chuỗi 4 tuần: buổi 1 = hôm nay − 7 ngày (đã check-in), buổi 2 = hôm nay ("Định kỳ 2/4"). Tất cả
// hoặc không như đặt định kỳ thật: một buổi trùng → bỏ cả chuỗi. Trả lý do bỏ hoặc null khi đã tạo.
async function seedTodaySeries(
  ctx: TodayContext,
  s: typeof STAFF_TODAY_SERIES,
): Promise<string | null> {
  const courtId = courtIdOf(ctx, s.court);
  const todayStart = planStart(ctx.t0, s.offset);
  const todayEnd = planStart(ctx.t0, s.offset + s.minutes);
  const firstStart = new Date(todayStart.getTime() - WEEK_MS);
  const firstEnd = new Date(todayEnd.getTime() - WEEK_MS);
  let problem = todaySlotProblem(ctx.today, todayStart, todayEnd, await venueHoursOf(s.court));
  const sessions = problem ? [] : buildOccurrences(firstStart, firstEnd, s.weeks);
  for (const o of sessions) {
    assertSeedDuration(`chuỗi khach2 ${o.date}`, o.startAt, o.endAt);
    if (!problem && (await hasOverlap(courtId, o.startAt, o.endAt))) {
      problem = `buổi ${o.date} trùng giờ đơn khác`;
    }
  }
  const price = problem ? null : await priceOf(courtId, firstStart, firstEnd);
  if (problem || !price) return `chuỗi định kỳ (${s.court}): ${problem ?? "khung chưa có giá"}`;

  const shape = seriesShape(firstStart, firstEnd);
  const series = await prisma.recurringBooking.create({
    data: {
      userId: ctx.userId,
      courtId,
      dayOfWeek: shape.dayOfWeek,
      startTime: shape.startTime,
      endTime: shape.endTime,
      startDate: toDbDate(shape.startDate),
      weeks: s.weeks,
    },
  });
  await prisma.booking.createMany({
    data: sessions.map((o) => ({
      userId: ctx.userId,
      courtId,
      startAt: o.startAt,
      endAt: o.endAt,
      totalPrice: price,
      recurringId: series.id,
      status: o.index === 1 ? BookingStatus.CHECKED_IN : BookingStatus.CONFIRMED,
      checkedInAt: o.index === 1 ? checkedInAtFor(o.startAt) : null,
      checkedInById: o.index === 1 ? ctx.staffId : null,
    })),
  });
  return null;
}

// Đơn HÔM NAY của khach2 cho lịch nhân viên (design staff-schedule mục 3, Q-QA-05): đủ trạng thái
// theo giờ chạy seed (đã check-in, đang diễn ra, trong cửa sổ, chưa tới giờ, đã huỷ, sân ngừng) và
// một chuỗi 4 tuần có buổi 2 hôm nay. Tạo NGAY (không gom createMany) để các đơn mẫu khác của khach2
// tạo sau thấy chúng khi kiểm trùng. Đơn ngoài giờ mở cửa / qua ngày / trùng giờ → bỏ và in lý do.
async function seedStaffToday(
  userId: number,
  staffId: number,
  courtIds: Record<string, number>,
  now: Date,
) {
  const ctx: TodayContext = {
    userId,
    staffId,
    courtIds,
    now,
    today: vietnamDateString(now),
    t0: ceilToSlot(now),
  };
  const skipped: string[] = [];
  for (const p of STAFF_TODAY_PLANS) {
    const reason = await seedTodayPlan(ctx, p);
    if (reason) skipped.push(reason);
  }
  const seriesReason = await seedTodaySeries(ctx, STAFF_TODAY_SERIES);
  if (seriesReason) skipped.push(seriesReason);

  for (const reason of skipped) console.log(`Bỏ đơn mẫu hôm nay của khach2 – ${reason}`);
  if (skipped.length > 0) {
    console.log("  (Gợi ý: chạy seed trong 08:00 – 19:00 giờ VN để có đủ đơn mẫu cho /staff)");
  }
}

// Đơn của khach2 cho lưới giờ trống (venue-browse mục 3, Q15, Q-QA-10, TL-12) và lịch nhân viên
// (staff-schedule). Mỗi lần seed: xoá chuỗi định kỳ của khach2 (cùng mọi buổi), đơn TƯƠNG LAI và đơn
// HÔM NAY (kể cả đã kết thúc) của riêng khach2, rồi tạo lại theo giờ chạy – chạy lại trong ngày không
// tích đơn cũ. Không đụng đơn của tài khoản khác.
// LƯU Ý: xoá MỌI chuỗi định kỳ của khach2 kể cả lịch sử (buổi đã qua, chuỗi đã huỷ) – khach2 mất lịch
// sử định kỳ mỗi lần seed (ghi trong docs/api/README.md). Cố ý: giữ chuỗi cũ thì buổi tương lai của
// nó trùng chuỗi mẫu tạo lại, và "Đơn của tôi" của khach2 tích chuỗi sau mỗi lần seed.
async function seedKhach2Bookings(
  userId: number,
  staffId: number,
  courtIds: Record<string, number>,
) {
  const now = new Date();
  const todayStartUtc = vietnamDayStartUtc(vietnamDateString(now));
  // Việc mẫu (do tài khoản seed tạo) đã bị xoá ở bước 1b. Đơn còn được việc của Quản lý THẬT gắn →
  // GIỮ đơn (không xoá, không để khoá ngoại SET NULL làm việc mất gắn kèm âm thầm) và in cảnh báo
  // (tasks Q-QA-09). Chuỗi vẫn xoá: recurring_id của đơn được giữ về NULL (ON DELETE SET NULL).
  const kept = await prisma.booking.count({ where: { userId, tasks: { some: {} } } });
  if (kept > 0) {
    console.log(
      `Cảnh báo: giữ ${kept} đơn mẫu của khach2 đang được công việc của Quản lý khác gắn (không làm mới)`,
    );
  }
  await deleteBookings({
    where: { userId, recurringId: { not: null }, tasks: { none: {} } },
  });
  await prisma.recurringBooking.deleteMany({ where: { userId } });
  await deleteBookings({
    where: {
      userId,
      tasks: { none: {} },
      OR: [{ endAt: { gt: now } }, { startAt: { gte: todayStartUtc } }],
    },
  });

  // Trước đơn "hôm nay" của venue-browse (planTodayBooking): đơn đó kiểm trùng với các đơn này
  await seedStaffToday(userId, staffId, courtIds, now);

  const today = vietnamDateString(now);
  // Giờ VN của ngày (hôm nay + dayOffset) → Date UTC
  const at = (dayOffset: number, hhmm: string) =>
    new Date(
      vietnamDayStartUtc(addDaysToDateString(today, dayOffset)).getTime() +
        hhmmToMinutes(hhmm) * 60_000,
    );
  const binhMinh = courtIds["nha-thi-dau-binh-minh/Sân cầu lông 1"];
  if (binhMinh === undefined) throw new Error("Seed: thiếu Sân cầu lông 1 của Bình Minh");
  const plans = [
    { day: 1, start: "18:00", end: "19:30", status: BookingStatus.CONFIRMED },
    // Đơn đã huỷ: ô 20:00, 20:30 vẫn phải hiện "Trống"
    { day: 1, start: "20:00", end: "21:00", status: BookingStatus.CANCELLED },
    { day: 5, start: "19:00", end: "20:00", status: BookingStatus.PENDING },
    { day: 12, start: "07:00", end: "08:00", status: BookingStatus.CONFIRMED },
  ];
  const data: Prisma.BookingCreateManyInput[] = [];
  for (const p of plans) {
    const startAt = at(p.day, p.start);
    const endAt = at(p.day, p.end);
    assertSeedDuration(`khach2 +${p.day} ngày ${p.start}`, startAt, endAt);
    const totalPrice = await priceOf(binhMinh, startAt, endAt);
    if (!totalPrice) throw new Error(`Seed: đơn khach2 ${p.start}–${p.end} chưa có giá`);
    if (p.status !== BookingStatus.CANCELLED && (await hasOverlap(binhMinh, startAt, endAt))) {
      console.log(`Bỏ đơn mẫu khach2 +${p.day} ngày ${p.start}–${p.end}: trùng giờ đơn khác`);
      continue;
    }
    data.push({ userId, courtId: binhMinh, startAt, endAt, totalPrice, status: p.status });
  }

  const todayBooking = await planTodayBooking(userId, now);
  if (todayBooking) data.push(todayBooking);
  await prisma.booking.createMany({ data });
}

// Đơn "trong 24 giờ tới" của customer (my-account TL-10, Q-QA-07): thử CANCEL_DEADLINE_PASSED.
// Giờ theo lúc chạy seed: mốc 30 phút kế tiếp sau now + 2 giờ (nextTodaySlot, như đơn hôm nay của
// khach2). Thử lần lượt các sân (Sao Mai Sân 2 – tránh sân khach2 dùng; rồi Đêm Xanh mở tới 24:00);
// không sân nào hợp lệ (ngoài giờ mở cửa, sang ngày hôm sau, trùng giờ) → bỏ và in cảnh báo.
// Đơn mẫu sắp tạo: giờ là Date (không phải `string | Date` như BookingCreateManyInput) để kiểm độ
// dài mà không cần ép kiểu; `data.push(soon)` bên dưới kiểm nó gán được vào BookingCreateManyInput.
type SeedBookingRow = {
  userId: number;
  courtId: number;
  startAt: Date;
  endAt: Date;
  totalPrice: Prisma.Decimal;
  status: BookingStatus;
};

async function planSoonBooking(
  userId: number,
  now: Date,
  candidates: { venueSlug: string; courtId: number }[],
): Promise<SeedBookingRow | null> {
  const reasons: string[] = [];
  for (const c of candidates) {
    const venue = await prisma.venue.findUniqueOrThrow({
      where: { slug: c.venueSlug },
      select: { openTime: true, closeTime: true },
    });
    const rules = await prisma.priceRule.findMany({
      where: { courtId: c.courtId, dayOfWeek: dayOfWeekOfDateString(vietnamDateString(now)) },
    });
    const slot = nextTodaySlot(now, venue, rules.map(toSlot));
    if (!slot.ok) {
      reasons.push(`${c.venueSlug}: ${slot.reason}`);
      continue;
    }
    if (await hasOverlap(c.courtId, slot.startAt, slot.endAt)) {
      reasons.push(`${c.venueSlug}: trùng giờ đơn khác`);
      continue;
    }
    return {
      userId,
      courtId: c.courtId,
      startAt: slot.startAt,
      endAt: slot.endAt,
      totalPrice: slot.totalPrice,
      status: BookingStatus.CONFIRMED,
    };
  }
  console.warn(`Cảnh báo: bỏ đơn "trong 24 giờ tới" của customer (${reasons.join("; ")})`);
  return null;
}

// Đơn mẫu của customer@demo.local (my-account TL-10, Q-QA-07): đủ trường hợp cho "Đơn của tôi".
// Mỗi lần seed: xoá MỌI đơn của riêng tài khoản này (gồm đơn tạo khi chạy thử Postman / nghiệm thu,
// trừ đơn đã gắn công việc) rồi tạo lại theo giờ chạy – chạy lại không nhân đôi, khách demo không
// chạm giới hạn 10 đơn sắp tới. Giá tính theo bảng giá vừa seed. Không đụng đơn tài khoản khác.
//   Sắp tới: ngày mai 18:00 (CONFIRMED), +3 ngày 19:00 (PENDING, huỷ được), đơn trong 24 giờ tới
//   Đã qua: 12 đơn (2 trang), 1 đơn CHECKED_IN
//   Đã huỷ: +5 ngày 18:00, cancelled_at = lúc seed − 1 giờ, cancelled_by = CUSTOMER
//   Quản lý huỷ hộ (admin-bookings mục 3, Q4): +6 ngày 18:00 (tương lai – "Đơn của tôi" hiện "Sân đã
//   huỷ đơn này: Sân bảo trì lưới") và −3 ngày 19:00 (đã qua); cancelled_by = ADMIN, cancelled_by_id =
//   admin@demo.local, cancel_reason = SEED_ADMIN_CANCEL_REASON
const SEED_ADMIN_CANCEL_REASON = "Sân bảo trì lưới";
async function seedCustomerBookings(
  userId: number,
  adminId: number,
  courtIds: Record<string, number>,
) {
  const now = new Date();
  await deleteBookings({ where: { userId, tasks: { none: {} } } });

  const pickleball1 = courtIds["clb-pickleball-sao-mai/Sân 1"];
  const pickleball2 = courtIds["clb-pickleball-sao-mai/Sân 2"];
  const football1 = courtIds["san-the-thao-anh-duong/Sân bóng 1"];
  const demXanh = courtIds["san-cau-long-dem-xanh/Sân cầu lông 1"];
  if (
    pickleball1 === undefined ||
    pickleball2 === undefined ||
    football1 === undefined ||
    demXanh === undefined
  ) {
    throw new Error("Seed: thiếu sân cho đơn mẫu của customer");
  }
  type Plan = {
    label: string;
    courtId: number;
    startAt: Date;
    endAt: Date;
    status: BookingStatus;
    cancelledAt?: Date;
    cancelledBy?: CancelActor; // mặc định CUSTOMER khi có cancelledAt
  };
  const plans: Plan[] = [
    {
      label: "ngày mai 18:00",
      courtId: pickleball1,
      startAt: vnTime(1, 18),
      endAt: vnTime(1, 19, 30),
      status: BookingStatus.CONFIRMED,
    },
    {
      label: "+3 ngày 19:00 (huỷ được)",
      courtId: football1,
      startAt: vnTime(3, 19),
      endAt: vnTime(3, 20),
      status: BookingStatus.PENDING,
    },
    {
      label: "+5 ngày 18:00 (đã huỷ)",
      courtId: pickleball1,
      startAt: vnTime(5, 18),
      endAt: vnTime(5, 19),
      status: BookingStatus.CANCELLED,
      cancelledAt: new Date(now.getTime() - 60 * 60_000),
    },
    {
      label: "+6 ngày 18:00 (Quản lý huỷ hộ)",
      courtId: pickleball1,
      startAt: vnTime(6, 18),
      endAt: vnTime(6, 19, 30),
      status: BookingStatus.CANCELLED,
      cancelledAt: new Date(now.getTime() - 2 * 60 * 60_000),
      cancelledBy: CancelActor.ADMIN,
    },
    {
      label: "-3 ngày 19:00 (Quản lý huỷ hộ, đã qua)",
      courtId: pickleball1,
      startAt: vnTime(-3, 19),
      endAt: vnTime(-3, 20),
      status: BookingStatus.CANCELLED,
      cancelledAt: vnTime(-3, 10),
      cancelledBy: CancelActor.ADMIN,
    },
  ];
  // 12 đơn đã qua (07:00–08:00 của 12 ngày trước), đơn mới nhất là CHECKED_IN
  for (let day = 1; day <= 12; day++) {
    plans.push({
      label: `-${day} ngày 07:00`,
      courtId: pickleball1,
      startAt: vnTime(-day, 7),
      endAt: vnTime(-day, 8),
      status: day === 1 ? BookingStatus.CHECKED_IN : BookingStatus.CONFIRMED,
    });
  }

  const data: Prisma.BookingCreateManyInput[] = [];
  for (const p of plans) {
    assertSeedDuration(`customer ${p.label}`, p.startAt, p.endAt);
    const totalPrice = await priceOf(p.courtId, p.startAt, p.endAt);
    if (!totalPrice) throw new Error(`Seed: đơn mẫu customer ${p.label} chưa có giá`);
    // Khách khác đã đặt khung này (qua web) → bỏ đơn mẫu, không tạo đơn trùng giờ
    if (p.status !== BookingStatus.CANCELLED && (await hasOverlap(p.courtId, p.startAt, p.endAt))) {
      console.log(`Bỏ đơn mẫu customer ${p.label}: trùng giờ đơn khác`);
      continue;
    }
    data.push({
      userId,
      courtId: p.courtId,
      startAt: p.startAt,
      endAt: p.endAt,
      status: p.status,
      totalPrice,
      cancelledAt: p.cancelledAt ?? null,
      cancelledBy: p.cancelledAt ? (p.cancelledBy ?? CancelActor.CUSTOMER) : null,
      // Khách tự huỷ: không lý do, không người huỷ (admin-bookings TL-8)
      cancelReason: p.cancelledBy === CancelActor.ADMIN ? SEED_ADMIN_CANCEL_REASON : null,
      cancelledById: p.cancelledBy === CancelActor.ADMIN ? adminId : null,
    });
  }
  const soon = await planSoonBooking(userId, now, [
    { venueSlug: "clb-pickleball-sao-mai", courtId: pickleball2 },
    { venueSlug: "san-cau-long-dem-xanh", courtId: demXanh },
  ]);
  if (soon) {
    assertSeedDuration("customer trong 24 giờ tới", soon.startAt, soon.endAt);
    data.push(soon);
  }
  await prisma.booking.createMany({ data });
  await seedSampleMove(userId, adminId, football1, vnTime(3, 19));
}

// Một dòng lịch sử dời mẫu (admin-calendar-dnd): đơn "+3 ngày 19:00" của khách được coi là đã được
// Quản lý dời từ 17:00 sang 19:00 cùng sân, cách đây 2 ngày (quá hạn hoàn tác) – để bảng chi tiết đơn
// ở /admin/bookings và "Đơn của tôi" có lịch sử khi demo. Không thay đổi giờ / giá của đơn.
async function seedSampleMove(userId: number, adminId: number, courtId: number, startAt: Date) {
  const booking = await prisma.booking.findFirst({
    where: { userId, courtId, startAt, moves: { none: {} } },
    select: { id: true, endAt: true, totalPrice: true },
  });
  if (!booking) return;
  const HOUR_MS = 3_600_000;
  await prisma.bookingMove.create({
    data: {
      bookingId: booking.id,
      kind: BookingMoveKind.MOVE,
      actorId: adminId,
      fromCourtId: courtId,
      fromStartAt: new Date(startAt.getTime() - 2 * HOUR_MS),
      fromEndAt: new Date(booking.endAt.getTime() - 2 * HOUR_MS),
      fromPrice: booking.totalPrice,
      toCourtId: courtId,
      toStartAt: startAt,
      toEndAt: booking.endAt,
      toPrice: booking.totalPrice,
      createdAt: new Date(Date.now() - 2 * 24 * HOUR_MS),
      // Đã "gửi thư" từ lâu: lịch sử mẫu không kích hoạt email
      notifiedAt: new Date(Date.now() - 2 * 24 * HOUR_MS),
    },
  });
}

// Chuỗi định kỳ mẫu của customer@demo.local (recurring-booking TL-10): 1 chuỗi 4 tuần ĐANG HOẠT
// ĐỘNG ở CLB Pickleball Sao Mai, buổi đầu sau lúc chạy seed ≥ 3 ngày (cả 4 buổi huỷ được) để thử
// "Đơn của tôi" (nhãn Định kỳ, Buổi k/4) và "Huỷ cả chuỗi". Chạy SAU seedCustomerBookings (hàm đó đã
// xoá mọi đơn của khách, gồm buổi của chuỗi cũ): xoá chuỗi cũ của khách rồi tạo lại – chạy lại không
// nhân đôi. Buổi tính theo đúng quy tắc của API (buildOccurrences: cộng 7 ngày theo lịch VN); giá theo
// bảng giá seed; khung đã có khách khác đặt thì thử phương án kế tiếp. Không tính vào giới hạn 10 đơn
// lẻ; khách demo còn đặt được 2 chuỗi nữa (giới hạn 3).
const SEED_RECURRING_WEEKS = 4;
async function seedCustomerRecurring(userId: number, courtIds: Record<string, number>) {
  // Đơn còn gắn công việc không bị xoá; khoá ngoại recurring_id ON DELETE SET NULL
  await prisma.recurringBooking.deleteMany({ where: { userId } });

  const candidates = [
    { court: "clb-pickleball-sao-mai/Sân 2", hour: 19 },
    { court: "clb-pickleball-sao-mai/Sân 3", hour: 19 },
    { court: "clb-pickleball-sao-mai/Sân 2", hour: 7 },
  ];
  for (const c of candidates) {
    const courtId = courtIds[c.court];
    if (courtId === undefined) continue;
    // +4 ngày theo lịch VN → luôn ≥ 3 ngày sau lúc chạy seed, dù chạy lúc mấy giờ
    const firstStart = vnTime(4, c.hour);
    const firstEnd = vnTime(4, c.hour + 1, 30);
    const sessions = buildOccurrences(firstStart, firstEnd, SEED_RECURRING_WEEKS);
    const price = await priceOf(courtId, firstStart, firstEnd);
    if (!price) continue;
    let clash = false;
    for (const o of sessions) {
      assertSeedDuration(`chuỗi customer ${o.date}`, o.startAt, o.endAt);
      if (await hasOverlap(courtId, o.startAt, o.endAt)) clash = true;
    }
    if (clash) continue;
    const shape = seriesShape(firstStart, firstEnd);
    const series = await prisma.recurringBooking.create({
      data: {
        userId,
        courtId,
        dayOfWeek: shape.dayOfWeek,
        startTime: shape.startTime,
        endTime: shape.endTime,
        startDate: toDbDate(shape.startDate),
        weeks: SEED_RECURRING_WEEKS,
      },
    });
    await prisma.booking.createMany({
      data: sessions.map((o) => ({
        userId,
        courtId,
        startAt: o.startAt,
        endAt: o.endAt,
        totalPrice: price,
        status: BookingStatus.CONFIRMED,
        recurringId: series.id,
      })),
    });
    return;
  }
  console.log("Bỏ chuỗi định kỳ mẫu của customer: mọi phương án đều trùng giờ hoặc thiếu giá");
}

// Cụm của staff2@demo.local (people TL-7): khác 3 cụm của staff@ (STAFF_VENUE_SLUGS)
const STAFF2_VENUE_SLUG = "nha-thi-dau-binh-minh";

// Xoá mọi đơn / chuỗi của một tài khoản seed (kể cả do người lạ tạo khi đăng ký trước email seed
// trên bản demo – people Q-QA-05). Không đụng đơn đã gắn công việc; chuỗi chỉ xoá khi không còn buổi.
async function deleteStrayBookings(userId: number) {
  await deleteBookings({ where: { userId, tasks: { none: {} } } });
  await prisma.recurringBooking.deleteMany({ where: { userId, bookings: { none: {} } } });
}

// Đơn mẫu của khach-ngung@demo.local (people TL-7): đúng 1 đơn đã qua (−7 ngày 18:00, CONFIRMED)
// để chi tiết khách có lịch sử. Xoá mọi đơn / chuỗi cũ trước.
async function seedInactiveCustomerBookings(userId: number, courtIds: Record<string, number>) {
  await deleteStrayBookings(userId);
  const courtId = courtIds["nha-thi-dau-binh-minh/Sân cầu lông 1"];
  if (courtId === undefined) throw new Error("Seed: thiếu Bình Minh / Sân cầu lông 1");
  const startAt = vnTime(-7, 18);
  const endAt = new Date(startAt.getTime() + 60 * 60_000);
  const totalPrice = await priceOf(courtId, startAt, endAt);
  if (!totalPrice) throw new Error("Seed: đơn khach-ngung chưa có giá");
  await prisma.booking.create({
    data: { userId, courtId, startAt, endAt, totalPrice, status: BookingStatus.CONFIRMED },
  });
}

// Đơn mẫu cho trang tổng quan admin (admin-dashboard design 3.1, Q14, TL-9): ~1.000–1.500 đơn của
// khach3–5 rải từ ngày 1 tháng trước tới hết tháng này trên các sân con đang hoạt động của cụm seed
// đang hoạt động. Đơn cũ của 3 tài khoản này đã xoá ở đầu main (trước các seed đơn khác, để đơn mẫu
// của customer / khach2 không bị đơn tổng quan lần trước chiếm giờ). Chạy SAU mọi seed đơn khác:
// bỏ khung trùng với MỌI đơn có sẵn (kể cả đơn đã huỷ – ô "Trống" mẫu giữ nguyên).
async function seedDashboardBookings(customerIds: number[], staffId: number, venueSlugs: string[]) {
  const now = new Date();
  const { from, to } = dashboardSeedRange(now);
  const venues = await prisma.venue.findMany({
    where: { slug: { in: venueSlugs }, isActive: true },
    select: {
      openTime: true,
      closeTime: true,
      courts: {
        where: { isActive: true },
        select: {
          id: true,
          priceRules: {
            select: { dayOfWeek: true, startTime: true, endTime: true, pricePerHour: true },
          },
        },
        orderBy: { id: "asc" },
      },
    },
    orderBy: { id: "asc" },
  });
  const courts: DashboardSeedCourt[] = venues.flatMap((v) =>
    v.courts.map((c) => {
      const rulesByDay = new Map<number, PricedSlot[]>();
      for (const r of c.priceRules) {
        rulesByDay.set(r.dayOfWeek, [...(rulesByDay.get(r.dayOfWeek) ?? []), toSlot(r)]);
      }
      return { id: c.id, openTime: v.openTime, closeTime: v.closeTime, rulesByDay };
    }),
  );
  const existing = await prisma.booking.findMany({
    where: {
      courtId: { in: courts.map((c) => c.id) },
      startAt: {
        gte: vietnamDayStartUtc(from),
        lt: vietnamDayStartUtc(addDaysToDateString(to, 1)),
      },
    },
    select: { courtId: true, startAt: true, endAt: true },
  });
  const rows = planDashboardBookings({
    now,
    courts,
    customerIds,
    existing,
    rng: seededRng(seedOfDate(vietnamDateString(now))),
  });
  for (const b of rows)
    assertSeedDuration(`tổng quan ${b.startAt.toISOString()}`, b.startAt, b.endAt);
  const data = toCreateMany(rows, staffId);
  for (let i = 0; i < data.length; i += 500) {
    await prisma.booking.createMany({ data: data.slice(i, i + 500) });
  }
  console.log(`Đơn mẫu trang tổng quan (khach3–5): ${rows.length} đơn từ ${from} tới ${to}`);
}

// Chi phí mẫu của MỌI cụm seed ở tháng trước và tháng này (admin-analytics design 3.3, BR-16, Q10):
// trang Thống kê của bản demo có lợi nhuận ngay khi mở, không có cảnh báo "chưa nhập chi phí". Chạy lại
// nhiều lần được: xoá khoản chi và dấu "không có chi phí" của các cụm seed trong 2 tháng đó rồi tạo lại,
// không đụng chi phí của cụm không phải seed. Người tạo / người sửa là Quản lý seed.
async function seedVenueExpenses(adminId: number, venueSlugs: string[]) {
  const now = new Date();
  const venues = await prisma.venue.findMany({
    where: { slug: { in: venueSlugs } },
    select: { id: true, name: true, courts: { where: { isActive: true }, select: { id: true } } },
    orderBy: { id: "asc" },
  });
  const plan = planVenueExpenses({
    now,
    venues: venues.map((v) => ({ id: v.id, name: v.name, activeCourtCount: v.courts.length })),
  });
  const months = [...new Set(plan.map((r) => toDbDate(`${r.month}-01`).getTime()))].map(
    (t) => new Date(t),
  );
  const venueIds = venues.map((v) => v.id);
  await prisma.venueExpense.deleteMany({
    where: { venueId: { in: venueIds }, month: { in: months } },
  });
  await prisma.venueExpenseFreeMonth.deleteMany({
    where: { venueId: { in: venueIds }, month: { in: months } },
  });
  await prisma.venueExpense.createMany({
    data: plan.map((r) => ({
      venueId: r.venueId,
      month: toDbDate(`${r.month}-01`),
      category: r.category,
      amount: new Prisma.Decimal(r.amount),
      note: r.note,
      createdById: adminId,
      updatedById: adminId,
    })),
  });
  console.log(
    `Chi phí mẫu: ${plan.length} khoản cho ${venues.length} cụm, tháng ${[...new Set(plan.map((r) => r.month))].join(", ")}`,
  );
}

async function main() {
  // Kiểm tra sau khi import (lib/prisma đã nạp .env) để đọc đúng NODE_ENV
  const policy = seedPolicy(process.env);
  if (!policy.allowed) {
    console.error(policy.reason);
    process.exitCode = 1;
    return;
  }

  const demoPasswordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Tài khoản cho 3 vai trò (+ staff2, khach-ngung của people TL-7) – danh sách ở seedUsers.ts
  // Upsert TUẦN TỰ (thứ tự id ổn định). Nhánh update GHI ĐÈ vai trò, họ tên, SĐT, mật khẩu demo và
  // trạng thái đúng giá trị seed cho MỌI tài khoản seed, và tăng token_version: người lạ đăng ký
  // trước một email seed trên bản demo mất quyền (phiên cũ 401, mật khẩu cũ hỏng) – people BR-18,
  // Q-QA-05; mật khẩu vừa ghi đè nên mọi phiên cũ hết hiệu lực (ADR-0008, review L1).
  // Tài khoản demoLogin: false (khach3–5) nhận mật khẩu ngẫu nhiên MỚI mỗi lần seed, không in ra
  // (admin-dashboard review M-1) – không ai đăng nhập được, kể cả người lạ đã đăng ký trước email đó.
  const accounts = [];
  for (const u of SEED_USERS) {
    const passwordHash = u.demoLogin ? demoPasswordHash : await bcrypt.hash(seedPasswordOf(u), 10);
    const data = { name: u.name, role: u.role, phone: u.phone, isActive: u.isActive, passwordHash };
    const account = await prisma.user.upsert({
      where: { email: u.email },
      update: { ...data, tokenVersion: { increment: 1 } },
      create: { ...data, email: u.email },
    });
    // tokenVersion tăng → thu hồi luôn phiên đăng nhập của tài khoản (account-tabs ADR-0030)
    await prisma.session.updateMany({
      where: { userId: account.id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: SessionRevokeReason.ADMIN },
    });
    accounts.push(account);
  }

  // Bản demo (DEMO_READONLY_EMAILS) chỉ hiện đủ liên hệ và cho huỷ hộ đơn của tài khoản trong
  // SEED_ACCOUNT_EMAILS (admin-bookings C-1, TB-1), và coi mọi tài khoản seed STAFF / ADMIN là demo
  // (people H-1): thêm tài khoản seed mới thì thêm vào danh sách đó (seedUsers.test.ts kiểm).
  const missing = unlistedSeedEmails(accounts, SEED_ACCOUNT_EMAILS);
  if (missing.length > 0) {
    throw new Error(`Thiếu trong SEED_ACCOUNT_EMAILS: ${missing.join(", ")}`);
  }

  const [admin, staff, customer, khach2, staff2, khachNgung, khach3, khach4, khach5] = accounts;
  if (
    !admin ||
    !staff ||
    !customer ||
    !khach2 ||
    !staff2 ||
    !khachNgung ||
    !khach3 ||
    !khach4 ||
    !khach5
  ) {
    throw new Error("Không tạo được đủ 9 tài khoản demo");
  }
  const dashboardOwners = [khach3.id, khach4.id, khach5.id];

  // 1b. Công việc (tasks 6.1, Q-QA-09): xoá MỌI việc do tài khoản seed tạo (gồm việc người xem demo
  // tạo bằng admin@) TRƯỚC khi làm mới đơn mẫu – đơn mẫu không còn việc mẫu gắn nên làm mới được.
  // Việc của Quản lý thật giữ nguyên. Dòng khoá task_boards (migration đã chèn) upsert cho chắc.
  await prisma.task.deleteMany({ where: { createdById: { in: accounts.map((a) => a.id) } } });
  await prisma.taskBoard.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

  // 1c. Chat với nhân viên (live-chat 2.7, BR-19): xoá mọi cuộc chat của tài khoản seed rồi tạo 1 cuộc
  // mở (khach2@ ↔ Ánh Dương) + 1 cuộc đã kết thúc hôm qua (customer@). Cuộc của người dùng thật giữ.
  // Cuộc chat không liên quan tới đơn nên làm ngay đây, trước phần làm mới đơn mẫu.
  const anhDuong = await prisma.venue.findUnique({
    where: { slug: "san-the-thao-anh-duong" },
    select: { id: true },
  });
  if (anhDuong) {
    await seedChat(prisma, {
      seedUserIds: accounts.map((a) => a.id),
      khach2Id: khach2.id,
      customerId: customer.id,
      staffId: staff.id,
      venueId: anhDuong.id,
    });
  } else {
    // Lần seed đầu: cụm chưa có; xoá chat cũ rồi tạo sau khi có cụm (bước 3c)
    await prisma.chatConversation.deleteMany({
      where: { customerId: { in: accounts.map((a) => a.id) } },
    });
  }

  // 2. Môn thể thao
  const sportNames = ["Bóng đá mini", "Pickleball", "Cầu lông"] as const;
  const sports = Object.fromEntries(
    await Promise.all(
      sportNames.map(async (name) => [
        name,
        await prisma.sport.upsert({
          where: { name },
          update: { isActive: true },
          create: { name, isActive: true },
        }),
      ]),
    ),
  ) as Record<(typeof sportNames)[number], { id: number }>;

  // 3. Cụm sân, sân con, bảng giá (tên và địa chỉ là dữ liệu giả)
  const venues: SeedVenue[] = [
    {
      name: "Sân thể thao Ánh Dương",
      slug: "san-the-thao-anh-duong",
      address: "Số 1 Đường Mẫu, Phường Demo",
      description: "Cụm sân bóng đá mini và cầu lông, có bãi giữ xe và căn tin.",
      courts: [
        {
          name: "Sân bóng 1",
          sport: "Bóng đá mini",
          price: { normal: 300_000, peak: 450_000, weekend: 500_000 },
        },
        {
          name: "Sân bóng 2",
          sport: "Bóng đá mini",
          price: { normal: 300_000, peak: 450_000, weekend: 500_000 },
        },
        {
          name: "Sân cầu lông 1",
          sport: "Cầu lông",
          price: { normal: 80_000, peak: 120_000, weekend: 120_000 },
        },
        // Sân con ngừng hoạt động: demo trạng thái trong /admin/venues
        {
          name: "Sân cầu lông 2",
          sport: "Cầu lông",
          price: { normal: 80_000, peak: 120_000, weekend: 120_000 },
          isActive: false,
        },
      ],
    },
    {
      name: "CLB Pickleball Sao Mai",
      slug: "clb-pickleball-sao-mai",
      address: "Số 2 Đường Mẫu, Phường Demo",
      description: "3 sân pickleball trong nhà, cho thuê vợt và bóng.",
      courts: [
        {
          name: "Sân 1",
          sport: "Pickleball",
          price: { normal: 120_000, peak: 180_000, weekend: 180_000 },
        },
        {
          name: "Sân 2",
          sport: "Pickleball",
          price: { normal: 120_000, peak: 180_000, weekend: 180_000 },
        },
        {
          name: "Sân 3",
          sport: "Pickleball",
          price: { normal: 120_000, peak: 180_000, weekend: 180_000 },
        },
      ],
    },
    // Cụm thứ 3 đang hoạt động (venue-browse Q15): cầu lông + pickleball, mô tả nhiều dòng.
    // "Sân cầu lông 2" cố ý thiếu giá 11:00–13:00 mọi ngày để lưới có ô "Nghỉ".
    {
      name: "Nhà thi đấu Bình Minh",
      slug: "nha-thi-dau-binh-minh",
      address: "Số 4 Đường Mẫu, Phường Demo",
      description: [
        "Nhà thi đấu trong nhà, sàn gỗ tiêu chuẩn.",
        "Có phòng thay đồ, nước uống và chỗ để xe máy.",
        "Sân cầu lông 2 nghỉ trưa 11:00 – 13:00 để vệ sinh sàn.",
      ].join("\n"),
      openTime: "05:00",
      closeTime: "22:00",
      courts: [
        {
          name: "Sân cầu lông 1",
          sport: "Cầu lông",
          price: { normal: 70_000, peak: 110_000, weekend: 110_000 },
        },
        {
          name: "Sân cầu lông 2",
          sport: "Cầu lông",
          price: { normal: 70_000, peak: 110_000, weekend: 110_000 },
          priceGap: { start: "11:00", end: "13:00" },
        },
        {
          name: "Sân pickleball 1",
          sport: "Pickleball",
          price: { normal: 100_000, peak: 150_000, weekend: 150_000 },
        },
      ],
    },
    // Cụm đang hoạt động nhưng mọi sân con ngừng: trang chi tiết mở được nhưng không có trong
    // danh sách / sitemap (venue-browse AC-03.4, Q2)
    {
      name: "Sân Pickleball Gió Nam",
      slug: "san-pickleball-gio-nam",
      address: "Số 5 Đường Mẫu, Phường Demo",
      description: "Cụm sân pickleball ngoài trời, đang thay mặt sân.",
      courts: [
        {
          name: "Sân 1",
          sport: "Pickleball",
          price: { normal: 100_000, peak: 150_000, weekend: 150_000 },
          isActive: false,
        },
      ],
    },
    // Cụm ĐANG HOẠT ĐỘNG mở tới nửa đêm (booking Q15, TL-7): thử đặt 23:00–24:00 và bị từ chối
    // khi qua nửa đêm (23:30–00:30 → OUTSIDE_OPENING_HOURS). Bảng giá phủ kín 06:00–24:00.
    {
      name: "Sân cầu lông Đêm Xanh",
      slug: "san-cau-long-dem-xanh",
      address: "Số 6 Đường Mẫu, Phường Demo",
      description: "Sân cầu lông mở tới nửa đêm cho người đi làm về muộn.",
      openTime: "06:00",
      closeTime: "24:00",
      courts: [
        {
          name: "Sân cầu lông 1",
          sport: "Cầu lông",
          price: { normal: 70_000, peak: 110_000, weekend: 110_000 },
        },
      ],
    },
    // Cụm ngừng hoạt động, mở tới nửa đêm (24:00, ADR-0004): demo bộ lọc trạng thái
    {
      name: "Sân bóng Hoàng Hôn",
      slug: "san-bong-hoang-hon",
      address: "Số 3 Đường Mẫu, Phường Demo",
      description: "Cụm sân bóng đá mini đang tạm ngừng hoạt động để sửa chữa.",
      openTime: "05:30",
      closeTime: "24:00",
      isActive: false,
      courts: [
        {
          name: "Sân bóng 1",
          sport: "Bóng đá mini",
          price: { normal: 300_000, peak: 450_000, weekend: 500_000 },
        },
      ],
    },
  ];

  const courtIds: Record<string, number> = {};
  const staffVenueIds: number[] = [];
  for (const v of venues) {
    // Ghi rõ giờ và trạng thái ở cả update và create: chạy lại seed đưa về trạng thái chuẩn
    const venueData = {
      name: v.name,
      address: v.address,
      description: v.description,
      openTime: v.openTime ?? "06:00",
      closeTime: v.closeTime ?? "23:00",
      isActive: v.isActive ?? true,
      // Ảnh bìa + bộ ảnh theo môn chính (ui-polish design-api)
      ...seedVenueImagesFor(v.slug),
    };
    const venue = await prisma.venue.upsert({
      where: { slug: v.slug },
      update: venueData,
      create: { ...venueData, slug: v.slug },
    });

    for (const c of v.courts) {
      const court = await prisma.court.upsert({
        where: { venueId_name: { venueId: venue.id, name: c.name } },
        update: { sportId: sports[c.sport].id, isActive: c.isActive ?? true },
        create: {
          name: c.name,
          venueId: venue.id,
          sportId: sports[c.sport].id,
          isActive: c.isActive ?? true,
        },
      });
      courtIds[`${v.slug}/${c.name}`] = court.id;

      // Làm mới bảng giá của sân để luôn khớp với file seed. Khung theo giờ mở cửa của cụm,
      // phủ kín (design pricing mục 3). Seed chạy một mình nên ghi thẳng, không khoá dòng sân.
      const fullRules = priceRulesFor(court.id, c.price, venueData.openTime, venueData.closeTime);
      const label = `${v.name} / ${c.name}`;
      assertFullCoverage(label, fullRules, venueData.openTime, venueData.closeTime);
      // Sân có priceGap: bỏ đúng khoảng đó (không kiểm phủ kín cho sân này)
      const rules = c.priceGap
        ? withPriceGap(fullRules, c.priceGap.start, c.priceGap.end)
        : fullRules;
      await prisma.priceRule.deleteMany({ where: { courtId: court.id } });
      await prisma.priceRule.createMany({ data: rules });
    }

    if (STAFF_VENUE_SLUGS.includes(v.slug)) {
      staffVenueIds.push(venue.id);
      await prisma.staffVenue.upsert({
        where: { userId_venueId: { userId: staff.id, venueId: venue.id } },
        update: {},
        create: { userId: staff.id, venueId: venue.id },
      });
    }
  }
  // Gỡ staff khỏi mọi cụm khác (kể cả dòng gán từ lần seed trước) – staff-schedule TL-4
  await prisma.staffVenue.deleteMany({
    where: { userId: staff.id, venueId: { notIn: staffVenueIds } },
  });
  // staff2@: đúng 1 cụm KHÔNG thuộc 3 cụm của staff@ (people TL-7)
  const staff2Venue = await prisma.venue.findUniqueOrThrow({
    where: { slug: STAFF2_VENUE_SLUG },
    select: { id: true },
  });
  await prisma.staffVenue.deleteMany({
    where: { userId: staff2.id, venueId: { not: staff2Venue.id } },
  });
  await prisma.staffVenue.upsert({
    where: { userId_venueId: { userId: staff2.id, venueId: staff2Venue.id } },
    update: {},
    create: { userId: staff2.id, venueId: staff2Venue.id },
  });

  // 3b. Xoá đơn tổng quan cũ của khach3–5 TRƯỚC các seed đơn khác (admin-dashboard 3.1): đơn mẫu của
  // customer / khach2 tạo lại theo giờ chạy không bị đơn tổng quan lần trước chiếm giờ
  for (const id of dashboardOwners) await deleteStrayBookings(id);

  // 4. Đơn mẫu của customer@demo.local (làm mới mỗi lần seed), kèm 1 chuỗi định kỳ 4 tuần
  await seedCustomerBookings(customer.id, admin.id, courtIds);
  await seedCustomerRecurring(customer.id, courtIds);

  // 4b. Đơn của khach2 cho lưới giờ trống và lịch nhân viên hôm nay (làm mới mỗi lần seed)
  await seedKhach2Bookings(khach2.id, staff.id, courtIds);

  // 4c. khach-ngung@: xoá mọi đơn / chuỗi (kể cả do người lạ tạo khi tài khoản đang mở) rồi tạo lại
  // đúng 1 đơn đã qua (people TL-7, Q-QA-05)
  await seedInactiveCustomerBookings(khachNgung.id, courtIds);

  // 4d. staff2@ (nhân viên seed, không có đơn mẫu): xoá đơn / chuỗi lạ – người lạ đăng ký trước
  // email này khi còn là khách rồi đặt sân, seed đổi về STAFF nhưng đơn vẫn chiếm giờ (review L-4)
  await deleteStrayBookings(staff2.id);

  // 4e. Đơn mẫu trang tổng quan của khach3–5 (sau mọi seed đơn khác, không trùng giờ)
  await seedDashboardBookings(
    dashboardOwners,
    staff.id,
    venues.map((v) => v.slug),
  );

  // 4f. Chi phí mẫu cho trang thống kê (admin-analytics): mọi cụm seed, tháng trước và tháng này
  await seedVenueExpenses(
    admin.id,
    venues.map((v) => v.slug),
  );

  // 5. Công việc mẫu trên bảng Kanban (tasks 6.1): 11 việc theo bảng design do admin@ tạo, giờ
  // theo lúc chạy seed.
  // Seed chạy một mình (không có lệnh ghi việc nào song song) nên ghi thẳng, không khoá task_boards.
  const now = new Date();
  const khach2Upcoming = await prisma.booking.findFirst({
    where: { userId: khach2.id, status: { not: BookingStatus.CANCELLED }, startAt: { gt: now } },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  if (!khach2Upcoming) console.log("Bỏ gắn đơn cho việc mẫu: khach2 không có đơn sắp tới");
  const courtOf = (key: string) => {
    const id = courtIds[key];
    if (id === undefined) throw new Error(`Seed: thiếu sân ${key}`);
    return id;
  };
  await prisma.task.createMany({
    data: taskSeedRows(now, {
      adminId: admin.id,
      staffId: staff.id,
      staff2Id: staff2.id,
      anhDuongFootball2: courtOf("san-the-thao-anh-duong/Sân bóng 2"),
      saoMai1: courtOf("clb-pickleball-sao-mai/Sân 1"),
      saoMai2: courtOf("clb-pickleball-sao-mai/Sân 2"),
      binhMinh1: courtOf("nha-thi-dau-binh-minh/Sân cầu lông 1"),
      binhMinh2: courtOf("nha-thi-dau-binh-minh/Sân cầu lông 2"),
      khach2BookingId: khach2Upcoming?.id ?? null,
    }),
  });

  // 5b. Chat mẫu cho lần seed đầu (cụm Ánh Dương vừa được tạo ở bước 3)
  if (!anhDuong) {
    const created = await prisma.venue.findUniqueOrThrow({
      where: { slug: "san-the-thao-anh-duong" },
      select: { id: true },
    });
    await seedChat(prisma, {
      seedUserIds: accounts.map((a) => a.id),
      khach2Id: khach2.id,
      customerId: customer.id,
      staffId: staff.id,
      venueId: created.id,
    });
  }

  console.log("Đã seed dữ liệu mẫu.");
  console.log(
    policy.printPassword
      ? `Tài khoản demo (mật khẩu chung: ${DEMO_PASSWORD}):`
      : "Tài khoản demo (mật khẩu: xem README, mục Tài khoản thử):",
  );
  console.log("  admin@demo.local    – Quản lý (11 công việc mẫu trên /admin/tasks)");
  console.log(
    "  staff@demo.local    – Nhân viên (Ánh Dương, Sao Mai, Đêm Xanh; lịch hôm nay theo giờ chạy seed)",
  );
  console.log(
    "  customer@demo.local – Khách hàng (mọi đơn, 2 đơn Quản lý huỷ hộ, 1 chuỗi định kỳ 4 tuần; làm mới theo giờ chạy seed)",
  );
  console.log(
    "  khach2@demo.local   – Khách hàng (đơn mẫu cho lưới giờ trống, lịch nhân viên hôm nay; chuỗi 4 tuần còn buổi tương lai để thử huỷ chuỗi)",
  );
  console.log("  staff2@demo.local   – Nhân viên (chỉ Nhà thi đấu Bình Minh; thử gán / gỡ cụm)");
  console.log(
    "  Hộp thư /staff/inbox: 1 cuộc chat đang mở của khach2@ (Ánh Dương) + 1 cuộc đã kết thúc của customer@",
  );
  console.log(
    "  khach-ngung@demo.local – Khách hàng ĐANG NGỪNG hoạt động (đăng nhập báo tài khoản bị ngừng)",
  );
  console.log(
    "  khach3–5@demo.local – Chủ đơn mẫu cho trang tổng quan /admin (mật khẩu ngẫu nhiên, không đăng nhập được)",
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
