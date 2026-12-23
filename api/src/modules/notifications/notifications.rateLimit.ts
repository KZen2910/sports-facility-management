import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";
import { accountKey, isSharedAccountCached } from "../chat/chat.shared";
import {
  NOTIFICATIONS_ACCOUNT_LIMIT,
  NOTIFICATIONS_ACCOUNT_WINDOW_MS,
  NOTIFICATIONS_READ_LIMIT,
  NOTIFICATIONS_READ_WINDOW_MS,
} from "./notifications.config";

// Đánh dấu đã đọc: 120 lần / phút / tài khoản (BR-13). PATCH /:id/read và POST /read-all dùng CHUNG
// một bộ đếm. Khoá từ req.user (đặt SAU requireAuth). Tài khoản demo dùng chung thì khoá thêm IP (như
// chat.rateLimit.ts). NODE_ENV=test nới hạn mức; test 429 dựng router với limiter nhỏ.
const TEST_LIMIT = 100_000;
const MESSAGE = "Bạn thao tác quá nhanh, vui lòng thử lại sau";

const keyOf = (req: Request): string =>
  req.user
    ? `notif:read:${accountKey(req.user.id, isSharedAccountCached(req.user.id), req)}`
    : clientKey(req);

export const createNotificationsReadLimiter = (
  limit: number = env.NODE_ENV === "test" ? TEST_LIMIT : NOTIFICATIONS_READ_LIMIT,
  windowMs: number = NOTIFICATIONS_READ_WINDOW_MS,
): RequestHandler => createRateLimiter({ windowMs, limit, message: MESSAGE, keyGenerator: keyOf });

export const notificationsReadLimiter = createNotificationsReadLimiter();

// Mọi route thông báo (kể cả GET): theo tài khoản, thay cho việc trừ vào trần IP chung
const accountKeyOf = (req: Request): string =>
  req.user
    ? `notif:all:${accountKey(req.user.id, isSharedAccountCached(req.user.id), req)}`
    : clientKey(req);

export const createNotificationsAccountLimiter = (
  limit: number = env.NODE_ENV === "test" ? TEST_LIMIT : NOTIFICATIONS_ACCOUNT_LIMIT,
  windowMs: number = NOTIFICATIONS_ACCOUNT_WINDOW_MS,
): RequestHandler =>
  createRateLimiter({ windowMs, limit, message: MESSAGE, keyGenerator: accountKeyOf });

export const notificationsAccountLimiter = createNotificationsAccountLimiter();
