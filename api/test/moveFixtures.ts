import request from "supertest";
import { app } from "../src/app";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { overlaps } from "../src/utils/time";
import { mkB, plus, vn } from "./adminBookingFixtures";
import { createCustomer, rule, setRules } from "./bookingFixtures";
import { cookieFor, createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp admin-calendar-dnd (test-cases.md "Dữ liệu chung"). "Bây giờ" N0 =
// Thứ Hai 07/12/2026 10:00 giờ VN. Cụm A mở 06:00 – 22:00: A1, A2 (pickleball, 200k/giờ ngày
// thường → 90 phút = 300.000 ₫; Thứ Bảy / Chủ Nhật 240k/giờ → 360.000 ₫), A3 (cầu lông), A4
// (pickleball, ngừng). Cụm B có B1 (pickleball). Test giả Date bằng vi.useFakeTimers({ toFake: ["Date"] }).

export const N0 = new Date("2026-12-07T03:00:00.000Z");
export { mkB, plus, vn };

const WEEKDAY = rule("00:00", "24:00", 200_000);
const WEEKEND = rule("00:00", "24:00", 240_000);

export const moveWorld = async () => {
  const pickleball = await createSport({ name: `QA Pickleball ${uid()}` });
  const badminton = await createSport({ name: `QA Cầu lông ${uid()}` });
  const A = await createVenue({ openTime: "06:00", closeTime: "22:00" });
  const B = await createVenue({ openTime: "06:00", closeTime: "22:00" });
  const priced = async (venueId: number, sportId: number, name: string, isActive = true) => {
    const court = await createCourt(venueId, sportId, { name, isActive, withPrices: false });
    await setRules(court.id, [WEEKDAY], [1, 2, 3, 4, 5]);
    await setRules(court.id, [WEEKEND], [0, 6]);
    return court;
  };
  const A1 = await priced(A.id, pickleball.id, "Sân 1");
  const A2 = await priced(A.id, pickleball.id, "Sân 2");
  const A3 = await priced(A.id, badminton.id, "Sân 3");
  const A4 = await priced(A.id, pickleball.id, "Sân 4", false);
  const A5 = await priced(A.id, pickleball.id, "Sân 5");
  const B1 = await priced(B.id, pickleball.id, "Sân B1");
  const QL = await createCustomer({ role: Role.ADMIN, name: "Nguyễn Văn Quản" });
  const QL2 = await createCustomer({ role: Role.ADMIN, name: "Quản lý Hai" });
  const NV = await createCustomer({ role: Role.STAFF, name: "Trần Thị B" });
  await prisma.staffVenue.create({ data: { userId: NV.user.id, venueId: A.id } });
  const KA = await createCustomer({ name: "Nguyễn Văn An", phone: "0901234567" });
  const KB = await createCustomer({ name: "Đặng Minh Đức", phone: "0912345678" });
  return { pickleball, badminton, A, B, A1, A2, A3, A4, A5, B1, QL, QL2, NV, KA, KB };
};
export type MoveWorld = Awaited<ReturnType<typeof moveWorld>>;

export type Booked = Awaited<ReturnType<typeof mkB>>;

// #123: KA, A1, Thứ Tư 09/12 18:00–19:30, CONFIRMED, 300.000
export const mkD123 = (w: MoveWorld, over: Partial<Parameters<typeof mkB>[0]> = {}) =>
  mkB({
    userId: w.KA.user.id,
    courtId: w.A1.id,
    startAt: vn("2026-12-09", "18:00"),
    price: 300_000,
    ...over,
  });

// Body dời: đích (sân, ngày, giờ) + giá kỳ vọng; `expected` lấy từ đơn như web đã thấy
export const moveBody = (
  b: { courtId: number; startAt: Date; status: BookingStatus },
  to: { courtId: number; date: string; time: string },
  expectedPrice = "300000",
) => ({
  courtId: to.courtId,
  startAt: vn(to.date, to.time).toISOString(),
  expectedPrice,
  expected: { courtId: b.courtId, startAt: b.startAt.toISOString(), status: b.status },
});

const withCookie = (req: request.Test, cookie?: string) =>
  cookie ? req.set("Cookie", cookie) : req;

export const postMove = (cookie: string | undefined, id: number | string, body?: unknown) => {
  const req = withCookie(request(app).post(`/api/admin/bookings/${id}/move`), cookie);
  return body === undefined ? req : req.send(body as object);
};
export const postUndo = (cookie: string | undefined, id: number | string, body?: unknown) => {
  const req = withCookie(request(app).post(`/api/admin/bookings/${id}/move/undo`), cookie);
  return body === undefined ? req : req.send(body as object);
};
export const getOptions = (
  cookie: string | undefined,
  id: number | string,
  query: Record<string, unknown> = {},
) => withCookie(request(app).get(`/api/admin/bookings/${id}/move-options`).query(query), cookie);

export { cookieFor };

// Bất biến: trên mỗi sân không có 2 đơn chưa huỷ chồng giờ (start < otherEnd && end > otherStart)
export const expectNoOverlap = async (courtIds: number[]): Promise<void> => {
  const rows = await prisma.booking.findMany({
    where: { courtId: { in: courtIds }, status: { not: BookingStatus.CANCELLED } },
    select: { id: true, courtId: true, startAt: true, endAt: true },
  });
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]!;
      const b = rows[j]!;
      if (a.courtId === b.courtId && overlaps(a.startAt, a.endAt, b.startAt, b.endAt)) {
        throw new Error(`đơn #${a.id} và #${b.id} chồng giờ trên sân ${a.courtId}`);
      }
    }
  }
};

// Ảnh chụp "đơn không đổi": cột của đơn + số dòng lịch sử
export const snapshotOf = async (id: number) => {
  const row = await prisma.booking.findUniqueOrThrow({ where: { id } });
  const moves = await prisma.bookingMove.count({ where: { bookingId: id } });
  return { ...row, moves };
};
