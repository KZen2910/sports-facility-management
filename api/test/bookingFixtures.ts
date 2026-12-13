import bcrypt from "bcryptjs";
import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { TEST_PASSWORD, uniqueEmail } from "./db";
import {
  cookieFor,
  createBookingRow,
  createCourt,
  createSport,
  createVenue,
  uid,
} from "./venueFixtures";

// Tiện ích cho test đặt sân (booking). Đặt sân có giới hạn 10 đơn sắp tới mỗi khách
// (BR-14), nên test tạo khách MỚI cho mỗi ca / mỗi vòng thay vì dùng chung một khách.

// Băm mật khẩu một lần (cost thấp) để tạo hàng trăm khách nhanh; test đặt sân không đăng nhập
// bằng mật khẩu (cookie ký trực tiếp). Email tiền tố "test-" → cleanupTestUsers dọn.
let hashed: Promise<string> | undefined;

export const createCustomer = async (
  data: { name?: string; phone?: string | null; role?: Role } = {},
) => {
  hashed ??= bcrypt.hash(TEST_PASSWORD, 4);
  const user = await prisma.user.create({
    data: {
      email: uniqueEmail("customer"),
      name: data.name ?? "Khách test",
      phone: data.phone ?? null,
      role: data.role ?? Role.CUSTOMER,
      passwordHash: await hashed,
    },
  });
  return { user, cookie: await cookieFor(user) };
};

export const customerCookie = async () => (await createCustomer()).cookie;

export type BookingBody = Record<string, unknown>;

export const postBookingBody = (cookie: string | undefined, body: BookingBody) => {
  const req = request(app).post("/api/bookings");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body);
};

export const getQuote = (query: Record<string, string | number>, cookie?: string) => {
  const req = request(app).get("/api/bookings/quote").query(query);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

// ----- "Bây giờ" cố định và ngày test (test-cases.md booking, mục Quy ước) -----
// Thứ Năm 12/11/2026 14:10 giờ VN. Test giả Date bằng vi.useFakeTimers({ toFake: ["Date"] })
// (khoá MySQL, Supertest, setTimeout vẫn chạy giờ thật).
export const NOW = new Date("2026-11-12T07:10:00.000Z");
export const TODAY = "2026-11-12"; // Thứ Năm (4)
export const TOMORROW = "2026-11-13"; // Thứ Sáu (5)
export const DAY_AFTER = "2026-11-14"; // Thứ Bảy (6)
export const D13 = "2026-11-25"; // hôm nay + 13
export const D14 = "2026-11-26"; // hôm nay + 14
export const THU = 4;
export const FRI = 5;

// Giờ VN "HH:mm" của ngày yyyy-MM-dd → Date UTC
export const vnInstant = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`);

// Khung [date hhmm, + minutes) → { startAt, endAt } dạng ISO UTC
export const slot = (date: string, start: string, minutes = 60) => {
  const s = vnInstant(date, start);
  return {
    startAt: s.toISOString(),
    endAt: new Date(s.getTime() + minutes * 60_000).toISOString(),
  };
};

export const bookingBody = (
  courtId: number | string,
  date: string,
  start: string,
  minutes = 60,
  extra: BookingBody = {},
): BookingBody => ({ courtId, ...slot(date, start, minutes), ...extra });

export type Rule = { startTime: string; endTime: string; pricePerHour: number };
export const rule = (startTime: string, endTime: string, pricePerHour: number): Rule => ({
  startTime,
  endTime,
  pricePerHour,
});

// Khung giá Pickleball của cụm A (mọi ngày): 06–17 @200k, 17–23 @300k
export const PB_RULES = [rule("06:00", "17:00", 200_000), rule("17:00", "23:00", 300_000)];

// Ghi cùng một bảng giá cho các ngày (mặc định cả 7 ngày)
export const setRules = (courtId: number, rules: Rule[], days = [0, 1, 2, 3, 4, 5, 6]) =>
  prisma.priceRule.createMany({
    data: days.flatMap((dayOfWeek) =>
      rules.map((x) => ({
        courtId,
        dayOfWeek,
        startTime: x.startTime,
        endTime: x.endTime,
        pricePerHour: new Prisma.Decimal(x.pricePerHour),
      })),
    ),
  });

// Cụm mới (slug "qa-…") có một sân con với bảng giá cho trước (mọi ngày)
export const singleCourtVenue = async (
  opts: { openTime?: string; closeTime?: string; rules?: Rule[]; name?: string } = {},
) => {
  const sport = await createSport();
  const venue = await createVenue({
    openTime: opts.openTime ?? "06:00",
    closeTime: opts.closeTime ?? "23:00",
  });
  const court = await createCourt(venue.id, sport.id, {
    name: opts.name ?? "Sân 1",
    withPrices: false,
  });
  await setRules(court.id, opts.rules ?? PB_RULES);
  return { sport, venue, court };
};

// Cụm A 06:00–23:00: Sân 1, Sân 2 (Pickleball, PB_RULES), Sân CL (Cầu lông, 06–23 @80k)
export const clusterA = async () => {
  const pickleball = await createSport({ name: `QA Pickleball ${uid()}` });
  const badminton = await createSport({ name: `QA Cầu lông ${uid()}` });
  const venue = await createVenue({ openTime: "06:00", closeTime: "23:00" });
  const s1 = await createCourt(venue.id, pickleball.id, { name: "Sân 1", withPrices: false });
  const s2 = await createCourt(venue.id, pickleball.id, { name: "Sân 2", withPrices: false });
  const cl = await createCourt(venue.id, badminton.id, { name: "Sân CL", withPrices: false });
  await setRules(s1.id, PB_RULES);
  await setRules(s2.id, PB_RULES);
  await setRules(cl.id, [rule("06:00", "23:00", 80_000)]);
  return { venue, pickleball, badminton, s1, s2, cl };
};

// Cụm N (giống "Đêm Xanh") 06:00–24:00, Sân N1 06–24 @100k
export const clusterN = () =>
  singleCourtVenue({
    closeTime: "24:00",
    rules: [rule("06:00", "24:00", 100_000)],
    name: "Sân N1",
  });

// Cụm Z 00:00–24:00, Sân Z1 00–24 @100k
export const clusterZ = () =>
  singleCourtVenue({
    openTime: "00:00",
    closeTime: "24:00",
    rules: [rule("00:00", "24:00", 100_000)],
    name: "Sân Z1",
  });

// Cụm H: Sân H1 hở giá 11:00–13:00 mọi ngày
export const clusterH = () =>
  singleCourtVenue({
    rules: [rule("06:00", "11:00", 100_000), rule("13:00", "23:00", 100_000)],
    name: "Sân H1",
  });

// Khách có `n` đơn sắp tới (Prisma, trên một sân riêng, ngày kia, mỗi đơn 1 giờ từ 06:00).
// Trạng thái xoay vòng PENDING / CONFIRMED / CHECKED_IN để kiểm mọi trạng thái giữ chỗ đều được đếm.
export const seedUpcoming = async (userId: number, n: number, date = DAY_AFTER) => {
  const { court } = await singleCourtVenue({ openTime: "00:00", closeTime: "24:00" });
  const statuses = [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];
  for (let i = 0; i < n; i++) {
    const start = vnInstant(date, `${String(6 + i).padStart(2, "0")}:00`);
    await createBookingRow({
      userId,
      courtId: court.id,
      startAt: start,
      endAt: new Date(start.getTime() + 60 * 60_000),
      status: statuses[i % statuses.length],
    });
  }
  return court;
};

export const countBookings = (where: Prisma.BookingWhereInput) =>
  prisma.booking.count({ where: { status: { not: BookingStatus.CANCELLED }, ...where } });
