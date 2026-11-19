import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type { CreateRecurringInput, RecurringPreviewQuery } from "./recurring.schema";
import * as recurringService from "./recurring.service";

// Controller chỉ lấy dữ liệu từ request và trả response; logic nằm trong service.
// userId LUÔN lấy từ phiên (requireAuth), không bao giờ từ body / query (BR-02).

const currentUserId = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};

// GET /api/recurring-bookings/preview
export const preview = async (req: Request, res: Response) => {
  const userId = currentUserId(req);
  const query = req.validated?.query as RecurringPreviewQuery;
  sendJson(res, { data: await recurringService.previewRecurring(userId, query) }, NO_STORE);
};

// POST /api/recurring-bookings – body đã qua validate (chỉ trường cho phép)
export const create = async (req: Request, res: Response) => {
  const userId = currentUserId(req);
  const now = new Date();
  const view = await recurringService.createRecurring(
    userId,
    req.body as CreateRecurringInput,
    now,
  );
  res.status(201).json({ data: view, meta: { serverTime: now } });
};
