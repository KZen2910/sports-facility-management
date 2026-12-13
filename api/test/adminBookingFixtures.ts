import { deleteBookings } from "./bookingCleanup";
import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, CancelActor, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { addDaysToDateString, toDbDate } from "../src/utils/time";
import { createCustomer } from "./bookingFixtures";
import { TEST_EMAIL_PREFIX, drainNotifications } from "./db";
import { cookieFor, createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp admin-bookings (test-cases.md, mục "Dữ liệu dùng chung").
// "Bây giờ" N0 = 09:00:00.000 Thứ Hai 23/11/2026 giờ VN. Test giả Date bằng
// vi.useFakeTimers({ toFake: ["Date"] }) (khoá MySQL, Supertest dùng giờ thật).

export const N0 = new Date("2026-11-23T02:00:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
// Giờ huỷ chuỗi mẫu (TL-16): 15:00 VN Thứ Ba 24/11 – buổi 24/11 còn 3 giờ
export const T_SERIES = new Date("2026-11-24T08:00:00.000Z");
export const REASON = "Sân 1 hỏng lưới";

// Giờ VN "HH:mm[:ss.SSS]" của ngày yyyy-MM-dd → Date UTC
export const vn = (date: string, time: string): Date => {
  const full = time.length === 5 ? `${time}:00.000` : time;
  return new Date(`${date}T${full}+07:00`);
};
export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

// Đơn thẳng bằng Prisma: đặt được mọi trạng thái, chuỗi, người check-in / huỷ, lý do
export type MkBooking = {
  userId: number;
  courtId: number;
  startAt: Date;
  minutes?: number;
  endAt?: Date; // ghi đè startAt + minutes (dữ liệu biên)
  status?: BookingStatus;
  price?: number;
  recurringId?: number | null;
  createdAt?: Date;
  checkedInAt?: Date | null;
  checkedInById?: number | null;
  cancelledAt?: Date | null;
  cancelledBy?: CancelActor | null;
  cancelledById?: number | null;
  cancelReason?: string | null;
};

export const mkB = (d: MkBooking) => {
  const status = d.status ?? BookingStatus.CONFIRMED;
  const cancelled = status === BookingStatus.CANCELLED;
  return prisma.booking.create({
    data: {
      userId: d.userId,
      courtId: d.courtId,
      startAt: d.startAt,
      endAt: d.endAt ?? plus(d.startAt, (d.minutes ?? 90) * MINUTE),
      status,
      totalPrice: new Prisma.Decimal(d.price ?? 450_000),
      recurringId: d.recurringId ?? null,
      ...(d.createdAt ? { createdAt: d.createdAt } : {}),
      checkedInAt:
        d.checkedInAt ??
        (status === BookingStatus.CHECKED_IN ? plus(d.startAt, -8 * MINUTE) : null),
      checkedInById: d.checkedInById ?? null,
      cancelledAt: d.cancelledAt ?? (cancelled ? plus(N0, -DAY) : null),
      cancelledBy: d.cancelledBy ?? (cancelled ? CancelActor.CUSTOMER : null),
      cancelledById: d.cancelledById ?? null,
      cancelReason: d.cancelReason ?? null,
    },
  });
};

// "Đơn không đổi" (test-cases Quy ước)
export const rowOf = (id: number) =>
  prisma.booking.findUniqueOrThrow({
    where: { id },
    select: {
      status: true,
      cancelledAt: true,
      cancelledBy: true,
      cancelledById: true,
      cancelReason: true,
      checkedInAt: true,
      checkedInById: true,
      updatedAt: true,
      userId: true,
      totalPrice: true,
    },
  });

// Chuỗi có sẵn: buổi đầu `date start`, `weeks` buổi cách 7 ngày, trạng thái theo statuses[k]
export const mkSeries = async (opts: {
  userId: number;
  courtId: number;
  date: string;
  start: string;
  minutes?: number;
  weeks: number;
  statuses?: BookingStatus[];
}) => {
  const minutes = opts.minutes ?? 90;
  const first = vn(opts.date, opts.start);
  const hhmm = (d: Date) => new Date(d.getTime() + 7 * HOUR).toISOString().slice(11, 16);
  const end = hhmm(plus(first, minutes * MINUTE));
  const series = await prisma.recurringBooking.create({
    data: {
      userId: opts.userId,
      courtId: opts.courtId,
      dayOfWeek: new Date(`${opts.date}T00:00:00Z`).getUTCDay(),
      startTime: opts.start,
      endTime: end === "00:00" ? "24:00" : end,
      startDate: toDbDate(opts.date),
      weeks: opts.weeks,
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
    },
  });
  const ids: number[] = [];
  for (let k = 0; k < opts.weeks; k++) {
    const row = await mkB({
      userId: opts.userId,
      courtId: opts.courtId,
      startAt: vn(addDaysToDateString(opts.date, 7 * k), opts.start),
      minutes,
      status: opts.statuses?.[k] ?? BookingStatus.CONFIRMED,
      recurringId: series.id,
    });
    ids.push(row.id);
  }
  return { series, ids };
};

// Chuỗi mẫu R12: khách KB, sân A2, 8 tuần Thứ Ba 18:00–19:30 từ 10/11: buổi 10/11 khách đã huỷ,
// 17/11 CONFIRMED (đã qua), 24/11 … 29/12 CONFIRMED.
export const R12_DATES = [
  "2026-11-10",
  "2026-11-17",
  "2026-11-24",
  "2026-12-01",
  "2026-12-08",
  "2026-12-15",
  "2026-12-22",
  "2026-12-29",
];
export const mkR12 = (w: AdminWorld, courtId = w.A2.id) =>
  mkSeries({
    userId: w.KB.user.id,
    courtId,
    date: R12_DATES[0]!,
    start: "18:00",
    weeks: 8,
    statuses: [BookingStatus.CANCELLED],
  });

// Khách có email riêng (KC: email chứa "50%_off")
const createWithEmail = async (local: string, name: string) => {
  const c = await createCustomer({ name });
  const user = await prisma.user.update({
    where: { id: c.user.id },
    data: { email: `${TEST_EMAIL_PREFIX}${local}-${uid()}@test.local` },
  });
  return { user, cookie: await cookieFor(user) };
};

// Thế giới test: cụm A, B, X, E, N; QL, QL2, NV, KA, KB, KP, KC. Tên cụm có tiền tố riêng của lần
// chạy để thứ tự A→Z tất định giữa các cụm của file.
export const adminWorld = async () => {
  const run = `QA${uid()}`;
  const pickleball = await createSport({ name: `QA Pickleball ${uid()}` });
  const badminton = await createSport({ name: `QA Cầu lông ${uid()}` });
  const venue = (name: string, extra: Parameters<typeof createVenue>[0] = {}) =>
    createVenue({ name: `${run} ${name}`, ...extra });
  const court = (venueId: number, name: string, isActive = true, sportId = pickleball.id) =>
    createCourt(venueId, sportId, { name, isActive, withPrices: true });

  const A = await venue("Cụm ABC", { openTime: "06:00", closeTime: "23:00" });
  const A1 = await court(A.id, "Sân 1");
  const A2 = await court(A.id, "Sân 2");
  const A3 = await court(A.id, "Sân 3", false);
  const A4 = await court(A.id, "Sân 4", false);
  const B = await venue("Bình Minh", { openTime: "06:00", closeTime: "22:00" });
  const B1 = await court(B.id, "Sân 1", true, badminton.id);
  const X = await venue("Hoàng Hôn", { isActive: false });
  const X1 = await court(X.id, "Sân 1");
  const E = await venue("Gió Nam");
  const N = await venue("Đêm Xanh", { openTime: "00:00", closeTime: "24:00" });
  const N1 = await court(N.id, "Sân 1", true, badminton.id);

  const QL = await createCustomer({ role: Role.ADMIN, name: "Nguyễn Văn Quản" });
  const QL2 = await createCustomer({ role: Role.ADMIN, name: "Quản lý Hai" });
  const NV = await createCustomer({ role: Role.STAFF, name: "Trần Thị B" });
  const KA = await createCustomer({ name: "Nguyễn Văn An", phone: "0901234567" });
  const KB = await createCustomer({ name: "Đặng Minh Đức", phone: "0912345678" });
  const KP = await createCustomer({ name: "Khách không số", phone: null });
  const KC = await createWithEmail("50%_off", "Khách Phần Trăm");
  await prisma.staffVenue.create({ data: { userId: NV.user.id, venueId: A.id } });

  return {
    run,
    pickleball,
    badminton,
    A,
    A1,
    A2,
    A3,
    A4,
    B,
    B1,
    X,
    X1,
    E,
    N,
    N1,
    QL,
    QL2,
    NV,
    KA,
    KB,
    KP,
    KC,
  };
};
export type AdminWorld = Awaited<ReturnType<typeof adminWorld>>;

// D123: KA, A1, Thứ Bảy 28/11 18:00–19:30, CONFIRMED, 450.000, tạo 20/11 10:15 VN
export const mkD123 = (w: AdminWorld, over: Partial<MkBooking> = {}) =>
  mkB({
    userId: w.KA.user.id,
    courtId: w.A1.id,
    startAt: vn("2026-11-28", "18:00"),
    createdAt: new Date("2026-11-20T03:15:00.000Z"),
    ...over,
  });

// Xoá mọi đơn / chuỗi của cụm test (giữ cụm, người dùng) – cho ca cần đếm toàn cục chính xác
export const wipeQaBookings = async () => {
  const qa = { court: { venue: { slug: { startsWith: "qa-" } } } };
  await drainNotifications(); // email TC-105
  await deleteBookings({ where: qa });
  await prisma.recurringBooking.deleteMany({ where: qa });
};

// ----- Request -----

const withCookie = (req: request.Test, cookie?: string) =>
  cookie ? req.set("Cookie", cookie) : req;

export const getList = (cookie: string | undefined, query: Record<string, unknown> = {}) =>
  withCookie(request(app).get("/api/admin/bookings").query(query), cookie);

export const getDetail = (cookie: string | undefined, id: number | string) =>
  withCookie(request(app).get(`/api/admin/bookings/${id}`), cookie);

export const postCancel = (cookie: string | undefined, id: number | string, body?: unknown) => {
  const req = withCookie(request(app).post(`/api/admin/bookings/${id}/cancel`), cookie);
  return body === undefined ? req : req.send(body as object);
};

export const postCancelSeries = (
  cookie: string | undefined,
  id: number | string,
  body?: unknown,
) => {
  const req = withCookie(request(app).post(`/api/admin/recurring-bookings/${id}/cancel`), cookie);
  return body === undefined ? req : req.send(body as object);
};

export const getCalendar = (cookie: string | undefined, query: Record<string, unknown> = {}) =>
  withCookie(request(app).get("/api/admin/calendar").query(query), cookie);

export const ITEM_KEYS = [
  "court",
  "createdAt",
  "customer",
  "date",
  "endAt",
  "endTime",
  "id",
  "recurring",
  "sport",
  "startAt",
  "startTime",
  "status",
  "totalPrice",
  "venue",
];
export const DETAIL_KEYS = [
  ...ITEM_KEYS,
  "cancelReason",
  "cancellable",
  "cancelledAt",
  "cancelledBy",
  "cancelledByUser",
  "checkedInAt",
  "checkedInBy",
  "movable",
  "moves",
  "statusEvents",
].sort();
