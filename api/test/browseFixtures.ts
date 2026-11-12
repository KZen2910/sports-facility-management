import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { hhmmToMinutes, vietnamDayStartUtc } from "../src/utils/time";
import { createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp của tra cứu công khai (venue-browse test-cases.md, mục Quy ước).
// "Bây giờ" cố định: Thứ 4, 11/11/2026 14:10 giờ VN (= 07:10Z). Chỉ giả Date.

export const NOW = new Date("2026-11-11T07:10:00.000Z");
export const TODAY = "2026-11-11"; // Thứ 4
export const TOMORROW = "2026-11-12"; // Thứ 5
export const DAY_AFTER = "2026-11-13"; // Thứ 6
export const SATURDAY = "2026-11-14";
export const SUNDAY = "2026-11-15";
export const PLUS_13 = "2026-11-24";
export const PLUS_14 = "2026-11-25";
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// [startTime, endTime, pricePerHour]
export type R = [string, string, number];

// Giờ VN của một ngày "yyyy-MM-dd" → Date UTC. "24:00" = 00:00 ngày hôm sau.
export const vnAt = (date: string, hhmm: string): Date =>
  new Date(vietnamDayStartUtc(date).getTime() + hhmmToMinutes(hhmm) * 60_000);

export const addRules = (courtId: number, rules: R[], days: number[] = ALL_DAYS) =>
  prisma.priceRule.createMany({
    data: days.flatMap((dayOfWeek) =>
      rules.map(([startTime, endTime, price]) => ({
        courtId,
        dayOfWeek,
        startTime,
        endTime,
        pricePerHour: new Prisma.Decimal(price),
      })),
    ),
  });

// Sân con có bảng giá cho trước (mặc định mọi ngày). rules = [] → chưa có khung nào.
export const mkCourt = async (
  venueId: number,
  sportId: number,
  name: string,
  rules: R[] = [["00:00", "24:00", 100_000]],
  opts: { isActive?: boolean; days?: number[] } = {},
) => {
  const court = await createCourt(venueId, sportId, {
    name,
    isActive: opts.isActive ?? true,
    withPrices: false,
  });
  if (rules.length > 0) await addRules(court.id, rules, opts.days);
  return court;
};

export const mkSport = (label: string, isActive = true) =>
  createSport({ name: `QA ${label} ${uid()}`, isActive });

export const mkVenue = createVenue;

// Cụm A (design test-cases): 06:00–23:00; Sân 1, Sân 2 (Pickleball, 06–17 @120k, 17–23 @200k),
// Sân CL (Cầu lông, 06–23 @80k).
export const setupA = async (opts: { name?: string; description?: string } = {}) => {
  const pickleball = await mkSport("Pickleball");
  const badminton = await mkSport("Cầu lông");
  const venue = await mkVenue({ name: opts.name ?? `QA Cụm A ${uid()}` });
  if (opts.description !== undefined) {
    await prisma.venue.update({
      where: { id: venue.id },
      data: { description: opts.description },
    });
  }
  const pb: R[] = [
    ["06:00", "17:00", 120_000],
    ["17:00", "23:00", 200_000],
  ];
  const s1 = await mkCourt(venue.id, pickleball.id, "Sân 1", pb);
  const s2 = await mkCourt(venue.id, pickleball.id, "Sân 2", pb);
  const cl = await mkCourt(venue.id, badminton.id, "Sân CL", [["06:00", "23:00", 80_000]]);
  return { pickleball, badminton, venue, s1, s2, cl };
};

export const mkBooking = (
  userId: number,
  courtId: number,
  date: string,
  start: string,
  end: string,
  status: BookingStatus = BookingStatus.CONFIRMED,
  endDate: string = date,
) =>
  prisma.booking.create({
    data: {
      userId,
      courtId,
      startAt: vnAt(date, start),
      endAt: vnAt(endDate, end),
      status,
      totalPrice: new Prisma.Decimal(123_000),
    },
  });

export const get = (path: string, query: Record<string, string | number> = {}) =>
  request(app).get(path).query(query);

// Danh sách V2 lọc theo từ khoá riêng của test (tách khỏi dữ liệu của test khác)
export const listNames = async (query: Record<string, string | number>) => {
  const res = await get("/api/venues", { pageSize: 12, ...query });
  if (res.status !== 200) throw new Error(`V2 trả ${res.status}: ${JSON.stringify(res.body)}`);
  return (res.body.data as Array<{ name: string }>).map((v) => v.name);
};

export const cellsOf = (
  body: {
    data: { courts: Array<{ id: number; cells: Array<{ start: string; status: string }> }> };
  },
  courtId: number,
) => {
  const court = body.data.courts.find((c) => c.id === courtId);
  if (!court) throw new Error(`Không có sân ${courtId} trong lưới`);
  return Object.fromEntries(court.cells.map((c) => [c.start, c.status])) as Record<string, string>;
};
