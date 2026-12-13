import type { Request, Response } from "express";
import { setAuthCookie } from "../../lib/authCookie";
import { unauthorized } from "../../lib/errors";
import { signAccessToken } from "../auth/auth.token";
import { getMyCheckInCode as getCode } from "../check-in-codes/checkInCode.service";
import { cancelBooking } from "../bookings/booking.cancel.service";
import { undoInfoOf } from "../bookings/booking.undo.read";
import type { UndoEventBody } from "../bookings/booking.undo.schema";
import { undoCancelAsCustomer } from "../bookings/booking.undo.service";
import { listMyBookings as listMine } from "../bookings/booking.mine.service";
import { cancelRecurring } from "../recurring/recurring.cancel.service";
import { getMyRecurring as getMine } from "../recurring/recurring.mine.service";
import type {
  BookingIdParam,
  ChangePasswordInput,
  MyBookingsQuery,
  RecurringIdParam,
  UpdateNotificationPrefInput,
  UpdateProfileInput,
} from "./me.schema";
import * as prefsService from "./me.notificationPrefs.service";
import * as meService from "./me.service";

// Controller chỉ đọc request (đã qua requireAuth + validate) và trả response; logic ở service.
// userId LUÔN lấy từ req.user (phiên), không bao giờ từ body / query (BR-02).
// Router đặt Cache-Control: no-store cho mọi response (dữ liệu cá nhân).

const currentUser = (req: Request) => {
  if (!req.user) throw unauthorized();
  return req.user;
};

// GET /api/me/bookings
export const listMyBookings = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const query = req.validated?.query as MyBookingsQuery;
  res.json(await listMine(user.id, query));
};

// POST /api/me/bookings/:id/cancel – không đọc body (body gửi kèm bị bỏ qua)
export const cancelMyBooking = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = req.validated?.params as BookingIdParam;
  const now = new Date();
  const { view, undo } = await cancelBooking({
    bookingId: id,
    actor: { userId: user.id, kind: "CUSTOMER" },
    now,
  });
  // ux-power 2.3: thêm `undo` + meta.serverTime (tương thích ngược: trường cũ giữ nguyên)
  res.json({ data: { ...view, undo: undoInfoOf(undo) }, meta: { serverTime: now.toISOString() } });
};

// POST /api/me/bookings/:id/cancel/undo – body chỉ nhận `eventId`; chủ đơn là req.user
export const undoCancelMyBooking = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = req.validated?.params as BookingIdParam;
  const { eventId } = req.body as UndoEventBody;
  const view = await undoCancelAsCustomer({ bookingId: id, eventId, userId: user.id });
  res.json({ data: view, meta: { serverTime: new Date().toISOString() } });
};

// GET /api/me/bookings/:id/check-in-code – mã QR check-in của đơn của chính mình (ADR-0015)
export const getMyCheckInCode = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = req.validated?.params as BookingIdParam;
  res.json(await getCode(user.id, id));
};

// GET /api/me/recurring-bookings/:id – chuỗi của chính mình, kèm mọi buổi
export const getMyRecurring = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = req.validated?.params as RecurringIdParam;
  const now = new Date();
  res.json({ data: await getMine(user.id, id, now), meta: { serverTime: now } });
};

// POST /api/me/recurring-bookings/:id/cancel – không đọc body (body gửi kèm bị bỏ qua)
export const cancelMyRecurring = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { id } = req.validated?.params as RecurringIdParam;
  const now = new Date();
  const { view, cancelledCount } = await cancelRecurring({
    recurringId: id,
    actor: { userId: user.id, kind: "CUSTOMER" },
    now,
  });
  res.json({ data: view, meta: { serverTime: now, cancelledCount } });
};

// GET /api/me/notification-preferences
export const getNotificationPrefs = async (req: Request, res: Response) => {
  const user = currentUser(req);
  res.json({ data: await prefsService.getNotificationPrefs(user.id) });
};

// PATCH /api/me/notification-preferences – chỉ { group, enabled }, userId luôn từ phiên
export const updateNotificationPref = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const { group, enabled } = req.body as UpdateNotificationPrefInput;
  res.json({ data: await prefsService.setNotificationPref(user.id, group, enabled) });
};

// PATCH /api/me
export const updateProfile = async (req: Request, res: Response) => {
  const user = currentUser(req);
  res.json({ data: await meService.updateProfile(user.id, req.body as UpdateProfileInput) });
};

// POST /api/me/password – phiên hiện tại nhận cookie mới (tv mới, hạn 7 ngày tính từ lúc đổi –
// BR-12); mọi phiên khác bị requireAuth từ chối ở request kế tiếp (ADR-0008). Không body.
export const changePassword = async (req: Request, res: Response) => {
  const user = currentUser(req);
  const session = await meService.changePassword(user, req.body as ChangePasswordInput);
  setAuthCookie(res, signAccessToken(session));
  res.status(204).end();
};
