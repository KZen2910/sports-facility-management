import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type { UndoEventBody } from "../bookings/booking.undo.schema";
import type { VerifyCheckInCodeInput } from "../check-in-codes/checkInCode.schema";
import { verifyCodeForStaff } from "../check-in-codes/checkInCode.service";
import type { StaffActor } from "./staff.scope";
import type { CheckInParam, StaffScheduleParam } from "./staff.schema";
import * as staffService from "./staff.service";

// Controller chỉ đọc request và trả response; quyền theo cụm kiểm trong service (ADR-0011).
// Mọi response no-store: dữ liệu có số điện thoại khách.

const actorOf = (req: Request): StaffActor => {
  if (!req.user) throw unauthorized();
  return { userId: req.user.id, role: req.user.role };
};

// GET /api/staff/venues
export const listVenues = async (req: Request, res: Response) => {
  sendJson(res, await staffService.listStaffVenues(actorOf(req)), NO_STORE);
};

// GET /api/staff/venues/:slug/schedule
export const getSchedule = async (req: Request, res: Response) => {
  const { slug } = req.validated?.params as StaffScheduleParam;
  sendJson(res, await staffService.getStaffSchedule(actorOf(req), slug), NO_STORE);
};

// POST /api/staff/bookings/:id/check-in – không đọc body; người check-in là req.user
export const checkIn = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as CheckInParam;
  sendJson(res, await staffService.checkInForStaff(actorOf(req), id), NO_STORE);
};

// POST /api/staff/bookings/:id/check-in/undo – body chỉ nhận `eventId`; người hoàn tác là req.user
export const undoCheckIn = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as CheckInParam;
  const { eventId } = req.body as UndoEventBody;
  sendJson(res, await staffService.undoCheckInForStaff(actorOf(req), id, eventId), NO_STORE);
};

// POST /api/staff/check-in-codes/verify – body { code }; chỉ đọc, không đổi dữ liệu (ADR-0015)
export const verifyCheckInCode = async (req: Request, res: Response) => {
  const { code } = req.body as VerifyCheckInCodeInput;
  sendJson(res, await verifyCodeForStaff(actorOf(req), code), NO_STORE);
};
