import request from "supertest";
import { app } from "../src/app";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { mkB, mkSeries, plus, vn } from "./adminBookingFixtures";
import { createCustomer } from "./bookingFixtures";
import { TEST_EMAIL_PREFIX, TEST_PASSWORD } from "./db";
import { sessionCookieOf } from "./meFixtures";
import { cookieFor, createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp people (test-cases.md people, mục "Dữ liệu dùng chung").
// "Bây giờ" N0 = 09:00:00.000 Thứ Ba 24/11/2026 giờ VN. Test giả Date bằng
// vi.useFakeTimers({ toFake: ["Date"] }) (khoá MySQL, Supertest dùng giờ thật).

export const N0 = new Date("2026-11-24T02:00:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const REASON = "Khách giữ sân hàng loạt";
export const MISSING_ID = 2_147_483_647;
export { mkB, mkSeries, plus, vn };

export const STAFF_KEYS = [
  "contactMasked",
  "createdAt",
  "email",
  "id",
  "isActive",
  "name",
  "phone",
  "venues",
];
export const CUSTOMER_KEYS = [
  "contactMasked",
  "createdAt",
  "email",
  "id",
  "isActive",
  "name",
  "phone",
  "stats",
];

export const testEmail = (label: string) => `${TEST_EMAIL_PREFIX}${label}-${uid()}@test.local`;

type Person = Awaited<ReturnType<typeof createCustomer>>;

// Người dùng có vai trò / tên / SĐT / trạng thái cho trước; cookie ký đúng token_version
export const person = async (
  role: Role,
  name: string,
  opts: { phone?: string | null; isActive?: boolean } = {},
): Promise<Person> => {
  const c = await createCustomer({ role, name, phone: opts.phone ?? null });
  if (opts.isActive === false) {
    const user = await prisma.user.update({ where: { id: c.user.id }, data: { isActive: false } });
    return { user, cookie: await cookieFor(user) };
  }
  return c;
};

export const assign = (userId: number, venueIds: number[]) =>
  prisma.staffVenue.createMany({ data: venueIds.map((venueId) => ({ userId, venueId })) });

export const peopleWorld = async () => {
  const run = `QA${uid()}`;
  const sport = await createSport({ name: `QA Pickleball ${uid()}` });
  const venue = (name: string, isActive = true) =>
    createVenue({ name: `${run} ${name}`, isActive, openTime: "00:00", closeTime: "24:00" });
  const A = await venue("Cụm ABC");
  const A1 = await createCourt(A.id, sport.id, { name: "Sân 1" });
  const A2 = await createCourt(A.id, sport.id, { name: "Sân 2" });
  const B = await venue("Cụm XYZ");
  const B1 = await createCourt(B.id, sport.id, { name: "Sân 1" });
  const X = await venue("Hoàng Hôn", false);
  const X1 = await createCourt(X.id, sport.id, { name: "Sân 1" });

  const QL = await person(Role.ADMIN, "Quản lý People");
  const QL2 = await person(Role.ADMIN, "Quản lý People 2");
  const NV1 = await person(Role.STAFF, "Trần Bình", { phone: "0912345678" });
  const NV2 = await person(Role.STAFF, "Lê An");
  const NV3 = await person(Role.STAFF, "Nhân viên Ngừng", { isActive: false });
  await assign(NV1.user.id, [A.id]);
  await assign(NV2.user.id, [B.id]);
  await assign(NV3.user.id, [A.id, X.id]);
  const KA = await person(Role.CUSTOMER, "Nguyễn An", { phone: "0901234567" });
  const KB = await person(Role.CUSTOMER, "Đặng Minh Đức", { phone: "0987654321" });
  const KP = await person(Role.CUSTOMER, "Khách không số");
  const KN = await person(Role.CUSTOMER, "Khách Ngừng", { isActive: false });
  return { run, sport, A, A1, A2, B, B1, X, X1, QL, QL2, NV1, NV2, NV3, KA, KB, KP, KN };
};
export type PeopleWorld = Awaited<ReturnType<typeof peopleWorld>>;

// Bộ KB6 (test-cases): 6 đơn sắp tới (3 CONFIRMED + 1 PENDING + chuỗi 2 buổi) + nhiễu. Trả id theo nhóm.
export const mkKB6 = async (w: PeopleWorld, userId: number, courtId = w.A1.id) => {
  const at = (date: string, time: string) => vn(date, time);
  const upcoming = [
    await mkB({ userId, courtId, startAt: at("2026-11-26", "06:00") }),
    await mkB({ userId, courtId, startAt: at("2026-11-27", "06:00") }),
    await mkB({ userId, courtId, startAt: at("2026-11-28", "06:00") }),
    await mkB({
      userId,
      courtId,
      startAt: at("2026-11-29", "06:00"),
      status: BookingStatus.PENDING,
    }),
  ];
  const series = await mkSeries({
    userId,
    courtId,
    date: "2026-12-01",
    start: "07:00",
    weeks: 2,
  });
  const noise = {
    earlyCheckIn: await mkB({
      userId,
      courtId,
      startAt: plus(N0, 20 * MINUTE),
      status: BookingStatus.CHECKED_IN,
    }),
    ongoing: await mkB({ userId, courtId, startAt: plus(N0, -30 * MINUTE), minutes: 90 }),
    past: await mkB({ userId, courtId, startAt: at("2026-11-20", "06:00") }),
    cancelledFuture: await mkB({
      userId,
      courtId,
      startAt: at("2026-11-30", "06:00"),
      status: BookingStatus.CANCELLED,
    }),
    startsNow: await mkB({ userId, courtId: w.A2.id, startAt: N0 }),
  };
  return {
    upcomingIds: [...upcoming.map((b) => b.id), ...series.ids],
    series,
    noise,
  };
};

// ----- Request -----

const withCookie = (req: request.Test, cookie?: string) =>
  cookie ? req.set("Cookie", cookie) : req;
const withBody = (req: request.Test, body?: unknown) =>
  body === undefined ? req : req.send(body as object);

export const SL = (cookie: string | undefined, query: Record<string, unknown> = {}) =>
  withCookie(request(app).get("/api/admin/staff").query(query), cookie);
export const SC = (cookie: string | undefined, body?: unknown) =>
  withBody(withCookie(request(app).post("/api/admin/staff"), cookie), body);
export const SV = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).put(`/api/admin/staff/${id}/venues`), cookie), body);
export const SP = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).post(`/api/admin/staff/${id}/reset-password`), cookie), body);
export const SS = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).patch(`/api/admin/staff/${id}/status`), cookie), body);
export const CL = (cookie: string | undefined, query: Record<string, unknown> = {}) =>
  withCookie(request(app).get("/api/admin/customers").query(query), cookie);
export const CD = (cookie: string | undefined, id: number | string) =>
  withCookie(request(app).get(`/api/admin/customers/${id}`), cookie);
export const CS = (cookie: string | undefined, id: number | string, body?: unknown) =>
  withBody(withCookie(request(app).patch(`/api/admin/customers/${id}/status`), cookie), body);
export const ME = (cookie: string | undefined) =>
  withCookie(request(app).get("/api/auth/me"), cookie);
export const LOGIN = (email: string, password = TEST_PASSWORD) =>
  request(app).post("/api/auth/login").send({ email, password });

// Đăng nhập thật, trả cookie phiên (có `tv`)
export const loginAs = async (email: string, password = TEST_PASSWORD): Promise<string> => {
  const res = await LOGIN(email, password);
  const cookie = sessionCookieOf(res);
  if (res.status !== 200 || !cookie) throw new Error(`Đăng nhập ${email} thất bại: ${res.status}`);
  return cookie;
};

export const deactivateBody = (extra: Record<string, unknown> = {}) => ({
  isActive: false,
  cancelUpcoming: true,
  reason: REASON,
  ...extra,
});

// "Tài khoản không đổi" (test-cases Quy ước)
export const accountOf = async (id: number) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: {
      role: true,
      isActive: true,
      tokenVersion: true,
      passwordHash: true,
      email: true,
      updatedAt: true,
    },
  });
  const venues = await prisma.staffVenue.findMany({
    where: { userId: id },
    select: { venueId: true },
    orderBy: { venueId: "asc" },
  });
  return { ...user, venues: venues.map((v) => v.venueId) };
};

export const detailsOf = (res: request.Response) =>
  (res.body.error?.details ?? []) as Array<{ field: string; message: string }>;
