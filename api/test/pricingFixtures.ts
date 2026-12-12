import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";
import { vnTime } from "./venueFixtures";

// Dữ liệu và tiện ích cho test tích hợp của chức năng pricing (test-cases.md, mục Quy ước).
// Ký hiệu khung: r("06:00", "17:00", 200_000) = { startTime, endTime, pricePerHour }.

export type RuleBody = { startTime: string; endTime: string; pricePerHour: number };

export const r = (startTime: string, endTime: string, pricePerHour = 200_000): RuleBody => ({
  startTime,
  endTime,
  pricePerHour,
});

export const base = (courtId: number) => `/api/admin/courts/${courtId}/price-rules`;

export const getPricing = (cookie: string, courtId: number) =>
  request(app).get(base(courtId)).set("Cookie", cookie);

export const putDay = (cookie: string, courtId: number, day: number, rules: unknown[]) =>
  request(app)
    .put(`${base(courtId)}/days/${day}`)
    .set("Cookie", cookie)
    .send({ rules });

export const copyDays = (cookie: string, courtId: number, fromDay: number, toDays: number[]) =>
  request(app)
    .post(`${base(courtId)}/copy-days`)
    .set("Cookie", cookie)
    .send({ fromDay, toDays });

export const copyTargets = (cookie: string, courtId: number) =>
  request(app)
    .get(`${base(courtId)}/copy-targets`)
    .set("Cookie", cookie);

export const copyCourts = (cookie: string, courtId: number, targetCourtIds: number[]) =>
  request(app)
    .post(`${base(courtId)}/copy-courts`)
    .set("Cookie", cookie)
    .send({ targetCourtIds });

// Ghi thẳng khung giá bằng Prisma (giả lập dữ liệu cũ, bỏ qua kiểm tra của API)
export const insertRules = (courtId: number, dayOfWeek: number, rules: RuleBody[]) =>
  prisma.priceRule.createMany({
    data: rules.map((x) => ({
      courtId,
      dayOfWeek,
      startTime: x.startTime,
      endTime: x.endTime,
      pricePerHour: new Prisma.Decimal(x.pricePerHour),
    })),
  });

// "Dữ liệu không đổi": khung giá của các sân, sắp (courtId, dayOfWeek, startTime), bỏ id
export const rulesOf = async (courtIds: number[]) =>
  (
    await prisma.priceRule.findMany({
      where: { courtId: { in: courtIds } },
      orderBy: [{ courtId: "asc" }, { dayOfWeek: "asc" }, { startTime: "asc" }, { id: "asc" }],
    })
  ).map((x) => ({
    courtId: x.courtId,
    dayOfWeek: x.dayOfWeek,
    startTime: x.startTime,
    endTime: x.endTime,
    pricePerHour: x.pricePerHour.toString(),
  }));

// Khung của một ngày dạng { startTime, endTime, pricePerHour: number } để so với body đã gửi
export const dayRules = async (courtId: number, dayOfWeek: number): Promise<RuleBody[]> =>
  (
    await prisma.priceRule.findMany({
      where: { courtId, dayOfWeek },
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
    })
  ).map((x) => r(x.startTime, x.endTime, x.pricePerHour.toNumber()));

// Số ngày tính từ hôm nay (lịch VN) tới thứ `dow` gần nhất, luôn ≥ 2 (sau ngày mai).
// `weeksLater` lùi thêm n tuần để mỗi vòng test dùng một ngày khác nhau.
// Lưu ý: thứ tự giữa các thứ khác nhau phụ thuộc hôm nay là thứ mấy (thứ gần hơn 2 ngày bị đẩy
// sang tuần sau), nên đừng dùng `startAt` để suy ra thứ tự tạo đơn – sắp theo `id`.
export const dayOffsetFor = (dow: number, weeksLater = 0): number => {
  const todayVn = new Date(Date.now() + 7 * 60 * 60_000).getUTCDay();
  let offset = (dow - todayVn + 7) % 7;
  if (offset < 2) offset += 7;
  return offset + weeksLater * 7;
};

// Giờ VN của thứ `dow` (≥ 2 ngày tới) → ISO UTC, dùng làm startAt / endAt của đơn
export const at = (dow: number, hour: number, minute = 0, weeksLater = 0) =>
  vnTime(dayOffsetFor(dow, weeksLater), hour, minute).toISOString();

export const postBooking = (cookie: string, courtId: number, startAt: string, endAt: string) =>
  request(app).post("/api/bookings").set("Cookie", cookie).send({ courtId, startAt, endAt });

export const deferred = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

export const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
