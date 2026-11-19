// Dữ liệu mẫu cho dev và demo. Chạy: cd api && npm run db:seed
// Chạy lại nhiều lần vẫn an toàn (upsert theo khoá duy nhất, không tạo trùng).
import bcrypt from "bcryptjs";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, CancelActor, Role, TaskStatus } from "../src/generated/prisma/enums";
// Dùng chung PrismaClient (đã cấu hình driver adapter) với ứng dụng
import { prisma } from "../src/lib/prisma";
import { calcPriceFromRules, toSlot } from "../src/modules/pricing/pricing.calc";
import { buildOccurrences, seriesShape } from "../src/modules/recurring/recurring.rules";
import {
  addDaysToDateString,
  dayOfWeekOfDateString,
  hhmmToMinutes,
  toDbDate,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../src/utils/time";
import { assertSeedDuration, nextTodaySlot } from "./seedBookings";
import { seedPolicy } from "./seedPolicy";
import { assertFullCoverage, type PriceTable, priceRulesFor, withPriceGap } from "./seedPrices";

// Mật khẩu chung của tài khoản demo. CHỈ dùng cho dev / demo, không dùng ở môi trường thật.
const DEMO_PASSWORD = "Demo@12345";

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

// Đơn của khach2 cho lưới giờ trống (venue-browse mục 3, Q15, Q-QA-10, TL-12). Mỗi lần seed: xoá
// đơn TƯƠNG LAI của riêng khach2 rồi tạo lại theo ngày chạy, để 14 ngày tới luôn có ô "Đã đặt".
// Không đụng đơn của tài khoản khác.
async function seedKhach2Bookings(userId: number, courtIds: Record<string, number>) {
  const now = new Date();
  await prisma.booking.deleteMany({ where: { userId, endAt: { gt: now } } });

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
async function seedCustomerBookings(userId: number, courtIds: Record<string, number>) {
  const now = new Date();
  await prisma.booking.deleteMany({ where: { userId, tasks: { none: {} } } });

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
      cancelledBy: p.cancelledAt ? CancelActor.CUSTOMER : null,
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

async function main() {
  // Kiểm tra sau khi import (lib/prisma đã nạp .env) để đọc đúng NODE_ENV
  const policy = seedPolicy(process.env);
  if (!policy.allowed) {
    console.error(policy.reason);
    process.exitCode = 1;
    return;
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Tài khoản cho 3 vai trò
  const accounts = await Promise.all(
    [
      { email: "admin@demo.local", name: "Quản lý Demo", role: Role.ADMIN },
      { email: "staff@demo.local", name: "Nhân viên Demo", role: Role.STAFF },
      {
        email: "customer@demo.local",
        name: "Khách hàng Demo",
        role: Role.CUSTOMER,
        phone: "0900000000",
      },
      // Khách thứ hai: đơn mẫu cho lưới giờ trống (venue-browse TL-11); bước 6 dùng để kiểm
      // "chỉ xem đơn của mình"
      {
        email: "khach2@demo.local",
        name: "Khách hàng Demo 2",
        role: Role.CUSTOMER,
        phone: "0900000002",
      },
    ].map((u) =>
      prisma.user.upsert({
        where: { email: u.email },
        // Chạy lại seed luôn đưa mật khẩu demo về đúng giá trị trong README. Mật khẩu vừa ghi đè
        // nên tăng token_version: mọi phiên cũ của tài khoản demo hết hiệu lực (ADR-0008, review L1)
        update: { name: u.name, role: u.role, passwordHash, tokenVersion: { increment: 1 } },
        create: { ...u, passwordHash },
      }),
    ),
  );

  const [admin, staff, customer, khach2] = accounts;
  if (!admin || !staff || !customer || !khach2) {
    throw new Error("Không tạo được đủ 4 tài khoản demo");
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
  for (const v of venues) {
    // Ghi rõ giờ và trạng thái ở cả update và create: chạy lại seed đưa về trạng thái chuẩn
    const venueData = {
      name: v.name,
      address: v.address,
      description: v.description,
      openTime: v.openTime ?? "06:00",
      closeTime: v.closeTime ?? "23:00",
      isActive: v.isActive ?? true,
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

    await prisma.staffVenue.upsert({
      where: { userId_venueId: { userId: staff.id, venueId: venue.id } },
      update: {},
      create: { userId: staff.id, venueId: venue.id },
    });
  }

  // 4. Đơn mẫu của customer@demo.local (làm mới mỗi lần seed), kèm 1 chuỗi định kỳ 4 tuần
  await seedCustomerBookings(customer.id, courtIds);
  await seedCustomerRecurring(customer.id, courtIds);

  // 4b. Đơn của khach2 cho lưới giờ trống (làm mới mỗi lần seed)
  await seedKhach2Bookings(khach2.id, courtIds);

  // 5. Công việc mẫu trên bảng Kanban
  const existingTasks = await prisma.task.count({ where: { createdById: admin.id } });
  if (existingTasks === 0) {
    await prisma.task.createMany({
      data: [
        {
          title: "Thay lưới Sân bóng 2",
          status: TaskStatus.NEW,
          position: 0,
          createdById: admin.id,
        },
        {
          title: "Dọn Sân 1 sau ca tối",
          status: TaskStatus.ASSIGNED,
          position: 0,
          createdById: admin.id,
          assigneeId: staff.id,
          courtId: courtIds["clb-pickleball-sao-mai/Sân 1"],
        },
        {
          title: "Kiểm tra đèn sân cầu lông",
          status: TaskStatus.DONE,
          position: 0,
          createdById: admin.id,
          assigneeId: staff.id,
        },
      ],
    });
  }

  console.log("Đã seed dữ liệu mẫu.");
  console.log(
    policy.printPassword
      ? `Tài khoản demo (mật khẩu chung: ${DEMO_PASSWORD}):`
      : "Tài khoản demo (mật khẩu: xem README, mục Tài khoản thử):",
  );
  console.log("  admin@demo.local    – Quản lý");
  console.log("  staff@demo.local    – Nhân viên");
  console.log(
    "  customer@demo.local – Khách hàng (mọi đơn + 1 chuỗi định kỳ 4 tuần làm mới theo giờ chạy seed)",
  );
  console.log("  khach2@demo.local   – Khách hàng (đơn mẫu cho lưới giờ trống)");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
