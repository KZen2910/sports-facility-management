import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type {
  AdminBookingsQuery,
  CalendarQuery,
  CancelBody,
  IdParam,
} from "./adminBookings.schema";
import * as service from "./adminBookings.service";
import { getAdminCalendar } from "./adminCalendar.service";

// Controller chỉ đọc request (đã qua requireAuth + requireRole(ADMIN) + validate) và trả response.
// Người huỷ LUÔN là req.user (BR-02), không bao giờ từ body / query / header. Mọi response no-store:
// dữ liệu có số điện thoại, email khách.

const adminIdOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};

// GET /api/admin/bookings
export const list = async (req: Request, res: Response) => {
  const query = req.validated?.query as AdminBookingsQuery;
  sendJson(res, await service.listAdminBookings(query, adminIdOf(req), new Date()), NO_STORE);
};

// GET /api/admin/bookings/:id
export const detail = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  sendJson(res, await service.getAdminBooking(id, adminIdOf(req), new Date()), NO_STORE);
};

// POST /api/admin/bookings/:id/cancel – body chỉ nhận `reason` (đã chuẩn hoá)
export const cancel = async (req: Request, res: Response) => {
  const adminId = adminIdOf(req);
  const { id } = req.validated?.params as IdParam;
  const { reason } = req.body as CancelBody;
  sendJson(res, await service.cancelAsAdmin(id, adminId, reason, new Date()), NO_STORE);
};

// POST /api/admin/recurring-bookings/:id/cancel
export const cancelSeries = async (req: Request, res: Response) => {
  const adminId = adminIdOf(req);
  const { id } = req.validated?.params as IdParam;
  const { reason } = req.body as CancelBody;
  sendJson(res, await service.cancelSeriesAsAdmin(id, adminId, reason, new Date()), NO_STORE);
};

// GET /api/admin/calendar
export const calendar = async (req: Request, res: Response) => {
  const query = req.validated?.query as CalendarQuery;
  sendJson(res, await getAdminCalendar(query, adminIdOf(req), new Date()), NO_STORE);
};
