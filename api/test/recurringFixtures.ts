import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, type CancelActor } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { addDaysToDateString, toDbDate } from "../src/utils/time";
import { clusterA, rule, setRules } from "./bookingFixtures";
import { createCourt, createSport, createVenue } from "./venueFixtures";

// Tiện ích cho test đặt định kỳ (test-cases recurring-booking, mục Quy ước).
// "Bây giờ" cố định: 18:00:00.000 Chủ Nhật 15/11/2026 giờ VN (= 2026-11-15T11:00:00.000Z).
// Hôm nay + 13 = 28/11/2026. Test giả Date bằng vi.useFakeTimers({ toFake: ["Date"] }).

export const NOW = new Date("2026-11-15T11:00:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export const S8_DATES = [
  "2026-11-17",
  "2026-11-24",
  "2026-12-01",
  "2026-12-08",
  "2026-12-15",
  "2026-12-22",
  "2026-12-29",
  "2027-01-05",
];

// Giờ VN "HH:mm[:ss.SSS]" của ngày yyyy-MM-dd → Date UTC
export const vn = (date: string, time: string): Date => {
  const full = time.length === 5 ? `${time}:00.000` : time;
  return new Date(`${date}T${full}+07:00`);
};

export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

// created_at mặc định của chuỗi tạo thẳng bằng Prisma: đủ xa trước NOW để không tính vào giới hạn
// "5 chuỗi tạo trong 24 giờ" (C-1). Ca cần chuỗi "vừa tạo" truyền createdAt riêng.
export const OLD_CREATED_AT = new Date("2026-11-01T00:00:00.000Z");

// Body buổi đầu + số tuần (ISO UTC)
export const seriesBody = (
  courtId: number | string,
  date: string,
  start: string,
  minutes: number,
  weeks: unknown,
  extra: Record<string, unknown> = {},
) => {
  const s = vn(date, start);
  return {
    courtId,
    startAt: s.toISOString(),
    endAt: plus(s, minutes * MINUTE).toISOString(),
    weeks,
    ...extra,
  };
};

// Chuỗi mẫu S8: Thứ Ba 17/11 18:00–19:30, 8 tuần
export const s8 = (courtId: number, extra: Record<string, unknown> = {}) =>
  seriesBody(courtId, "2026-11-17", "18:00", 90, 8, extra);

export const postRecurring = (cookie: string | undefined, body: unknown) => {
  const req = request(app).post("/api/recurring-bookings");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body as object);
};

export const getPreview = (cookie: string | undefined, query: Record<string, unknown>) => {
  const req = request(app).get("/api/recurring-bookings/preview").query(query);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

export const getSeries = (cookie: string | undefined, id: number | string) => {
  const req = request(app).get(`/api/me/recurring-bookings/${id}`);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

export const cancelSeries = (cookie: string | undefined, id: number | string, body?: object) => {
  const req = request(app).post(`/api/me/recurring-bookings/${id}/cancel`);
  if (cookie) req.set("Cookie", cookie);
  return body ? req.send(body) : req;
};

// Tạo đơn thẳng bằng Prisma
export const mkBooking = (data: {
  userId: number;
  courtId: number;
  startAt: Date;
  minutes?: number;
  status?: BookingStatus;
  price?: number;
  recurringId?: number | null;
  cancelledAt?: Date | null;
  cancelledBy?: CancelActor | null;
}) =>
  prisma.booking.create({
    data: {
      userId: data.userId,
      courtId: data.courtId,
      startAt: data.startAt,
      endAt: plus(data.startAt, (data.minutes ?? 60) * MINUTE),
      status: data.status ?? BookingStatus.CONFIRMED,
      totalPrice: new Prisma.Decimal(data.price ?? 100_000),
      recurringId: data.recurringId ?? null,
      cancelledAt: data.cancelledAt ?? null,
      cancelledBy: data.cancelledBy ?? null,
    },
  });

// Chuỗi có sẵn (Prisma): buổi đầu `date start`, `weeks` buổi cách 7 ngày; trạng thái từng buổi theo
// `statuses[k]` (mặc định CONFIRMED). Trả chuỗi và id các buổi.
export const createRecurringRow = async (opts: {
  userId: number;
  courtId: number;
  date: string;
  start: string;
  minutes?: number;
  weeks: number;
  dayOfWeek?: number;
  statuses?: BookingStatus[];
  price?: number;
  createdAt?: Date;
}) => {
  const minutes = opts.minutes ?? 90;
  const first = vn(opts.date, opts.start);
  const end = plus(first, minutes * MINUTE);
  const hhmm = (d: Date) => new Date(d.getTime() + 7 * HOUR).toISOString().slice(11, 16);
  const series = await prisma.recurringBooking.create({
    data: {
      userId: opts.userId,
      courtId: opts.courtId,
      dayOfWeek: opts.dayOfWeek ?? new Date(`${opts.date}T00:00:00Z`).getUTCDay(),
      startTime: opts.start,
      endTime: hhmm(end) === "00:00" ? "24:00" : hhmm(end),
      startDate: toDbDate(opts.date),
      weeks: opts.weeks,
      createdAt: opts.createdAt ?? OLD_CREATED_AT,
    },
  });
  const ids: number[] = [];
  for (let k = 0; k < opts.weeks; k++) {
    const status = opts.statuses?.[k] ?? BookingStatus.CONFIRMED;
    const row = await mkBooking({
      userId: opts.userId,
      courtId: opts.courtId,
      startAt: vn(addDaysToDateString(opts.date, 7 * k), opts.start),
      minutes,
      status,
      price: opts.price,
      recurringId: series.id,
      cancelledAt: status === BookingStatus.CANCELLED ? new Date("2026-11-10T03:00:00Z") : null,
    });
    ids.push(row.id);
  }
  return { series, ids };
};

// Số dòng cả DB ở 2 bảng ("không tạo gì" = không đổi)
export const countAll = async () => ({
  recurring: await prisma.recurringBooking.count(),
  bookings: await prisma.booking.count(),
});

// Câu SQL tự nối: số cặp đơn giữ chỗ chồng giờ trên cùng sân (phải luôn là 0)
export const overlappingPairs = async (courtIds: number[]): Promise<number> => {
  if (courtIds.length === 0) return 0;
  const rows = await prisma.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n FROM bookings a JOIN bookings b
      ON a.court_id = b.court_id AND a.id < b.id
     AND a.start_at < b.end_at AND a.end_at > b.start_at
    WHERE a.court_id IN (${Prisma.join(courtIds)})
      AND a.status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN')
      AND b.status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN')`;
  return Number(rows[0]?.n ?? 0);
};

// Số chuỗi đang hoạt động của khách (BR-08)
export const activeSeriesCount = (userId: number, now: Date) =>
  prisma.recurringBooking.count({
    where: {
      userId,
      bookings: {
        some: {
          status: {
            in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
          },
          endAt: { gt: now },
        },
      },
    },
  });

// Bộ cụm sân của test-cases (mục Quy ước): Cụm A (Sân 1, Sân 2, A3 ngừng, G1 chỉ có giá Thứ Hai),
// Cụm N 06–24, Cụm Z 00–24, Cụm X ngừng (X1), Sân M1 thuộc môn ngừng.
export const recurringWorld = async () => {
  const a = await clusterA();
  const a3 = await createCourt(a.venue.id, a.pickleball.id, {
    name: "Sân A3",
    isActive: false,
    withPrices: false,
  });
  await setRules(a3.id, [rule("06:00", "23:00", 300_000)]);
  const g1 = await createCourt(a.venue.id, a.pickleball.id, { name: "Sân G1", withPrices: false });
  await setRules(g1.id, [rule("06:00", "23:00", 300_000)], [1]);

  const vN = await createVenue({ openTime: "06:00", closeTime: "24:00" });
  const n1 = await createCourt(vN.id, a.pickleball.id, { name: "Sân N1", withPrices: false });
  await setRules(n1.id, [rule("06:00", "24:00", 100_000)]);

  const vZ = await createVenue({ openTime: "00:00", closeTime: "24:00" });
  const z1 = await createCourt(vZ.id, a.pickleball.id, { name: "Sân Z1", withPrices: false });
  await setRules(z1.id, [rule("00:00", "24:00", 100_000)]);

  const vX = await createVenue({ isActive: false });
  const x1 = await createCourt(vX.id, a.pickleball.id, { name: "Sân X1", withPrices: false });
  await setRules(x1.id, [rule("06:00", "23:00", 300_000)]);

  const offSport = await createSport({ isActive: false });
  const m1 = await createCourt(a.venue.id, offSport.id, { name: "Sân M1", withPrices: false });
  await setRules(m1.id, [rule("06:00", "23:00", 300_000)]);

  return { ...a, a3, g1, venueN: vN, n1, venueZ: vZ, z1, venueX: vX, x1, m1 };
};

export type World = Awaited<ReturnType<typeof recurringWorld>>;
