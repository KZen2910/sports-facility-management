import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { createCustomer } from "./bookingFixtures";
import { createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp staff-schedule (test-cases.md, mục "Dữ liệu dùng chung").
// "Bây giờ" N0 = 17:45:00.000 Thứ Năm 19/11/2026 giờ VN. Test giả Date bằng
// vi.useFakeTimers({ toFake: ["Date"] }) (khoá MySQL, Supertest dùng giờ thật).

export const N0 = new Date("2026-11-19T10:45:00.000Z");
export const TODAY = "2026-11-19";
export const TOMORROW = "2026-11-20";
export const YESTERDAY = "2026-11-18";
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

// Giờ VN "HH:mm[:ss.SSS]" của ngày yyyy-MM-dd → Date UTC
export const vn = (date: string, time: string): Date => {
  const full = time.length === 5 ? `${time}:00.000` : time;
  return new Date(`${date}T${full}+07:00`);
};
export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

// Đơn thẳng bằng Prisma: đặt được mọi trạng thái, chuỗi, người check-in
export const mkStaffBooking = (data: {
  userId: number;
  courtId: number;
  startAt: Date;
  minutes?: number;
  status?: BookingStatus;
  price?: number;
  recurringId?: number | null;
  checkedInAt?: Date | null;
  checkedInById?: number | null;
}) =>
  prisma.booking.create({
    data: {
      userId: data.userId,
      courtId: data.courtId,
      startAt: data.startAt,
      endAt: plus(data.startAt, (data.minutes ?? 90) * MINUTE),
      status: data.status ?? BookingStatus.CONFIRMED,
      totalPrice: new Prisma.Decimal(data.price ?? 270_000),
      recurringId: data.recurringId ?? null,
      checkedInAt:
        data.checkedInAt ??
        (data.status === BookingStatus.CHECKED_IN ? plus(data.startAt, -8 * MINUTE) : null),
      checkedInById: data.checkedInById ?? null,
      cancelledAt: data.status === BookingStatus.CANCELLED ? plus(N0, -HOUR) : null,
    },
  });

// Dòng đơn trong DB để kiểm "đơn không đổi"
export const staffRowOf = (id: number) =>
  prisma.booking.findUniqueOrThrow({
    where: { id },
    select: {
      status: true,
      checkedInAt: true,
      checkedInById: true,
      cancelledAt: true,
      updatedAt: true,
    },
  });

export const getStaffVenues = (cookie?: string) => {
  const req = request(app).get("/api/staff/venues");
  if (cookie) req.set("Cookie", cookie);
  return req;
};

export const getSchedule = (cookie: string | undefined, slug: string) => {
  const req = request(app).get(`/api/staff/venues/${slug}/schedule`);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

export const postCheckIn = (cookie: string | undefined, id: number | string, body?: object) => {
  const req = request(app).post(`/api/staff/bookings/${id}/check-in`);
  if (cookie) req.set("Cookie", cookie);
  return body ? req.send(body) : req;
};

export const assign = (userId: number, venueId: number) =>
  prisma.staffVenue.create({ data: { userId, venueId } });
export const unassign = (userId: number, venueId: number) =>
  prisma.staffVenue.deleteMany({ where: { userId, venueId } });

export const ITEM_KEYS = [
  "checkIn",
  "checkedInAt",
  "checkedInBy",
  "customer",
  "endAt",
  "endTime",
  "id",
  "recurring",
  "startAt",
  "startTime",
  "status",
  "totalPrice",
];

// Thế giới test (test-cases.md): cụm A, B, C, D, X, Y, E; NV, NV2, NV0, QL, KA, KP, KB.
// Tên cụm có tiền tố riêng của lần chạy để thứ tự A→Z tất định giữa các cụm của file.
export const staffWorld = async () => {
  const run = `QA${uid()}`;
  const pickleball = await createSport({ name: `QA Pickleball ${uid()}` });
  const badminton = await createSport({ name: `QA Cầu lông ${uid()}` });
  const venue = (name: string, extra: Parameters<typeof createVenue>[0] = {}) =>
    createVenue({ name: `${run} ${name}`, ...extra });
  const court = (venueId: number, name: string, isActive = true, sportId = pickleball.id) =>
    createCourt(venueId, sportId, { name, isActive, withPrices: true });

  const A = await venue("Ánh Dương", { openTime: "06:00", closeTime: "23:00" });
  const A1 = await court(A.id, "Sân 1");
  const A2 = await court(A.id, "Sân 2");
  const A3 = await court(A.id, "Sân 3", false);
  const A4 = await court(A.id, "Sân 4", false);
  const B = await venue("Bình Minh", { openTime: "06:00", closeTime: "22:00" });
  const B1 = await court(B.id, "Sân 1");
  const C = await venue("Sao Mai", { openTime: "06:00", closeTime: "23:00" });
  const C1 = await court(C.id, "Sân 1");
  const D = await venue("Đêm Xanh", { openTime: "00:00", closeTime: "24:00" });
  const D1 = await court(D.id, "Sân 1", true, badminton.id);
  const X = await venue("Hoàng Hôn", { isActive: false });
  const X1 = await court(X.id, "Sân 1");
  const Y = await venue("Gió Bắc", { isActive: false });
  const Y1 = await court(Y.id, "Sân 1");
  const Y2 = await court(Y.id, "Sân 2", false);
  const E = await venue("Gió Nam");
  const E1 = await court(E.id, "Sân 1", false);

  const NV = await createCustomer({ role: Role.STAFF, name: "Nhân viên QA" });
  const NV2 = await createCustomer({ role: Role.STAFF, name: "Nhân viên QA 2" });
  const NV0 = await createCustomer({ role: Role.STAFF, name: "Nhân viên chưa gán" });
  const QL = await createCustomer({ role: Role.ADMIN, name: "Quản lý QA" });
  const KA = await createCustomer({ name: "Nguyễn Văn An", phone: "0901234567" });
  const KP = await createCustomer({ name: "Khách không số", phone: null });
  const KB = await createCustomer({ name: "Khách B", phone: "0907654321" });

  for (const v of [A, B, D, X, Y, E]) await assign(NV.user.id, v.id);
  await assign(NV2.user.id, A.id);
  // X (cụm ngừng) có một đơn CONFIRMED hôm nay → hiện trong ô chọn (BR-10)
  const xBooking = await mkStaffBooking({
    userId: KA.user.id,
    courtId: X1.id,
    startAt: vn(TODAY, "18:00"),
  });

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
    C,
    C1,
    D,
    D1,
    X,
    X1,
    Y,
    Y1,
    Y2,
    E,
    E1,
    NV,
    NV2,
    NV0,
    QL,
    KA,
    KP,
    KB,
    xBooking,
  };
};

export type StaffWorld = Awaited<ReturnType<typeof staffWorld>>;

// D101: khách KA, sân A1, 18:00–19:30 hôm nay, CONFIRMED, 270.000 (mỗi lần gọi một đơn mới)
export const mkD101 = (w: StaffWorld, over: Partial<Parameters<typeof mkStaffBooking>[0]> = {}) =>
  mkStaffBooking({
    userId: w.KA.user.id,
    courtId: w.A1.id,
    startAt: vn(TODAY, "18:00"),
    ...over,
  });
