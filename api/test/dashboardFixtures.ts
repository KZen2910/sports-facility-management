import { deleteBookings } from "./bookingCleanup";
import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, CancelActor, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { createCustomer } from "./bookingFixtures";
import { drainNotifications } from "./db";
import { createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp admin-dashboard (test-cases.md "Dữ liệu dùng chung").
// "Bây giờ" N0 = 10:00:00.000 Thứ Năm 26/11/2026 giờ VN. Route test giả Date bằng
// vi.useFakeTimers({ toFake: ["Date"] }) + vi.setSystemTime (Supertest, MySQL vẫn chạy giờ thật).

export const N0 = new Date("2026-11-26T03:00:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const MAX_INT = 2_147_483_647;

// Giờ VN "HH:mm[:ss.SSS]" của ngày yyyy-MM-dd → Date UTC. "24:00" → 00:00 VN hôm sau.
export const vn = (date: string, time: string): Date => {
  if (time === "24:00") return new Date(new Date(`${date}T00:00:00.000+07:00`).getTime() + DAY);
  const full = time.length === 5 ? `${time}:00.000` : time;
  return new Date(`${date}T${full}+07:00`);
};
export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

export type MkBooking = {
  userId: number;
  courtId: number;
  startAt: Date;
  endAt?: Date;
  minutes?: number; // mặc định 60
  status?: BookingStatus;
  price?: number | string;
  createdAt?: Date;
  cancelledAt?: Date | null;
  recurringId?: number | null;
};

// Dữ liệu một đơn (giữ trạng thái nhất quán: CHECKED_IN có checkedInAt, CANCELLED có cancelledAt)
export const bookingData = (d: MkBooking): Prisma.BookingCreateManyInput => {
  const status = d.status ?? BookingStatus.CONFIRMED;
  const cancelled = status === BookingStatus.CANCELLED;
  return {
    userId: d.userId,
    courtId: d.courtId,
    startAt: d.startAt,
    endAt: d.endAt ?? plus(d.startAt, (d.minutes ?? 60) * MINUTE),
    status,
    totalPrice: new Prisma.Decimal(d.price ?? 100_000),
    recurringId: d.recurringId ?? null,
    createdAt: d.createdAt ?? plus(d.startAt, -3 * DAY),
    checkedInAt: status === BookingStatus.CHECKED_IN ? plus(d.startAt, -5 * MINUTE) : null,
    cancelledAt:
      d.cancelledAt !== undefined ? d.cancelledAt : cancelled ? plus(N0, -2 * DAY) : null,
    cancelledBy: cancelled || d.cancelledAt ? CancelActor.CUSTOMER : null,
  };
};

export const mkB = (d: MkBooking) => prisma.booking.create({ data: bookingData(d) });

// Thế giới test: A "Ánh Dương" 06:00–22:00 (A1, A2 hoạt động; A3 ngừng); B "Sao Mai" 06:30–24:00
// (B1); X ngừng (X1 hoạt động trong cụm ngừng); E hoạt động, không sân con. QL, QLD (ADMIN), NV
// (STAFF), KA (CUSTOMER "Nguyễn Văn An", có SĐT).
export const dashboardWorld = async () => {
  const run = `QA${uid()}`;
  const sport = await createSport({ name: `QA Pickleball ${uid()}` });
  const venue = (name: string, extra: Parameters<typeof createVenue>[0] = {}) =>
    createVenue({ name: `${run} ${name}`, ...extra });
  const court = (venueId: number, name: string, isActive = true) =>
    createCourt(venueId, sport.id, { name, isActive, withPrices: true });

  const A = await venue("Ánh Dương", { openTime: "06:00", closeTime: "22:00" });
  const A1 = await court(A.id, "Sân 1");
  const A2 = await court(A.id, "Sân 2");
  const A3 = await court(A.id, "Sân 3", false);
  const B = await venue("Sao Mai", { openTime: "06:30", closeTime: "24:00" });
  const B1 = await court(B.id, "Sân 1");
  const X = await venue("Hoàng Hôn", { isActive: false });
  const X1 = await court(X.id, "Sân 1");
  const E = await venue("Gió Nam");

  const QL = await createCustomer({ role: Role.ADMIN, name: "Nguyễn Văn Quản" });
  const QLD = await createCustomer({ role: Role.ADMIN, name: "Quản lý Demo Test" });
  const NV = await createCustomer({ role: Role.STAFF, name: "Trần Thị B" });
  const KA = await createCustomer({ name: "Nguyễn Văn An", phone: "0912345678" });
  return { run, sport, A, A1, A2, A3, B, B1, X, X1, E, QL, QLD, NV, KA, court, venue };
};
export type DashboardWorld = Awaited<ReturnType<typeof dashboardWorld>>;

// Xoá đơn trên mọi sân của các cụm cho trước (giữ cụm, người dùng)
export const wipeVenueBookings = async (venueIds: number[]) => {
  await drainNotifications();
  await deleteBookings({ where: { court: { venueId: { in: venueIds } } } });
};

// ----- Request -----

export type DashboardPath = "revenue" | "today" | "occupancy" | "overdue-tasks";

export const getDash = (
  path: DashboardPath | string,
  cookie: string | undefined,
  query: Record<string, unknown> | string = {},
) => {
  const req = request(app).get(`/api/admin/dashboard/${path}`).query(query);
  return cookie ? req.set("Cookie", cookie) : req;
};

// Body 200 kiểu đơn giản cho test (các khoá được kiểm riêng)
export type RevenuePeriodBody = {
  key: string;
  from: string;
  to: string;
  amount: string;
  count: number;
  previous: { from: string; to: string; amount: string; count: number };
  direction: string;
  changePercent: number | null;
  series: { date: string; amount: string }[];
};

export const periodOf = (body: { data: { periods: RevenuePeriodBody[] } }, key: string) => {
  const p = body.data.periods.find((x) => x.key === key);
  if (!p) throw new Error(`Không có kỳ ${key}`);
  return p;
};
