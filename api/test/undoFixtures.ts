import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

// Request và truy vấn dùng chung cho test hoàn tác huỷ / check-in (ux-power, PR-1). Dùng cùng với
// moveWorld() của moveFixtures (KA khách, QL / QL2 Quản lý, NV nhân viên cụm A, A1..A5 sân cụm A).

const withCookie = (req: request.Test, cookie?: string) =>
  cookie ? req.set("Cookie", cookie) : req;

const send = (req: request.Test, body?: unknown) =>
  body === undefined ? req : req.send(body as object);

// POST /api/admin/bookings/:id/cancel/undo
export const postUndoCancel = (cookie: string | undefined, id: number | string, body?: unknown) =>
  send(withCookie(request(app).post(`/api/admin/bookings/${id}/cancel/undo`), cookie), body);

// POST /api/me/bookings/:id/cancel/undo
export const postMeUndoCancel = (cookie: string | undefined, id: number | string, body?: unknown) =>
  send(withCookie(request(app).post(`/api/me/bookings/${id}/cancel/undo`), cookie), body);

// POST /api/staff/bookings/:id/check-in/undo
export const postUndoCheckIn = (cookie: string | undefined, id: number | string, body?: unknown) =>
  send(withCookie(request(app).post(`/api/staff/bookings/${id}/check-in/undo`), cookie), body);

// Lịch sử trạng thái của đơn theo id tăng dần
export const eventsOf = (bookingId: number) =>
  prisma.bookingStatusEvent.findMany({ where: { bookingId }, orderBy: { id: "asc" } });

export const eventKinds = async (bookingId: number): Promise<string[]> =>
  (await eventsOf(bookingId)).map((e) => e.kind);

export const codeOf = (res: { body: { error?: { code?: string } } }): string | undefined =>
  res.body?.error?.code;
