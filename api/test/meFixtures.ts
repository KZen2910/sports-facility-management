import request from "supertest";
import { app } from "../src/app";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, type CancelActor } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";

// Tiện ích cho test my-account (test-cases.md my-account, mục Quy ước).
// "Bây giờ" cố định: 18:00:00.000 Thứ Sáu 13/11/2026 giờ VN (= 2026-11-13T11:00:00.000Z).
// Test giả Date bằng vi.useFakeTimers({ toFake: ["Date"] }) (khoá MySQL, Supertest dùng giờ thật).

export const NOW = new Date("2026-11-13T11:00:00.000Z");
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

// Giờ VN "HH:mm[:ss.SSS]" của ngày yyyy-MM-dd → Date UTC
export const vn = (date: string, time: string): Date => {
  const full = time.length === 5 ? `${time}:00.000` : time;
  return new Date(`${date}T${full}+07:00`);
};

export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

// Tạo đơn thẳng bằng Prisma (đặt được mọi trạng thái, cancelledAt, recurringId, giá)
export const mkRow = (data: {
  userId: number;
  courtId: number;
  startAt: Date;
  minutes?: number;
  status?: BookingStatus;
  price?: number;
  cancelledAt?: Date | null;
  cancelledBy?: CancelActor | null;
  recurringId?: number | null;
}) =>
  prisma.booking.create({
    data: {
      userId: data.userId,
      courtId: data.courtId,
      startAt: data.startAt,
      endAt: plus(data.startAt, (data.minutes ?? 60) * MINUTE),
      status: data.status ?? BookingStatus.CONFIRMED,
      totalPrice: new Prisma.Decimal(data.price ?? 300_000),
      cancelledAt: data.cancelledAt ?? null,
      cancelledBy: data.cancelledBy ?? null,
      recurringId: data.recurringId ?? null,
    },
  });

export const listMine = (cookie: string | undefined, query: Record<string, unknown> = {}) => {
  const req = request(app).get("/api/me/bookings").query(query);
  if (cookie) req.set("Cookie", cookie);
  return req;
};

export const cancelMine = (cookie: string | undefined, id: number | string, body?: object) => {
  const req = request(app).post(`/api/me/bookings/${id}/cancel`);
  if (cookie) req.set("Cookie", cookie);
  return body ? req.send(body) : req;
};

// Dòng đơn trong DB (để kiểm "đơn không đổi")
export const rowOf = (id: number) =>
  prisma.booking.findUniqueOrThrow({
    where: { id },
    select: {
      status: true,
      cancelledAt: true,
      cancelledBy: true,
      updatedAt: true,
      userId: true,
      totalPrice: true,
    },
  });

// Lấy giá trị cookie access_token từ Set-Cookie của response ("access_token=…")
export const sessionCookieOf = (res: request.Response): string | undefined => {
  const raw = (res.get("Set-Cookie") ?? []).find((c) => c.startsWith("access_token="));
  if (!raw) return undefined;
  const value = /^access_token=([^;]*)/.exec(raw)?.[1] ?? "";
  return value ? `access_token=${value}` : undefined;
};

// Response có Set-Cookie xoá access_token (rỗng, hết hạn 1970)
export const clearsCookie = (res: request.Response): boolean =>
  (res.get("Set-Cookie") ?? []).some(
    (c) => /^access_token=;/.test(c) && /Expires=Thu, 01 Jan 1970/.test(c),
  );
