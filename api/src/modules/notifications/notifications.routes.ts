import { type RequestHandler, Router } from "express";
import { notFound } from "../../lib/errors";
import { noStore } from "../../lib/http";
import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { markSharedAccount } from "../chat/chat.shared";
import * as controller from "./notifications.controller";
import {
  notificationsAccountLimiter as defaultAccountLimiter,
  notificationsReadLimiter as defaultReadLimiter,
} from "./notifications.rateLimit";
import {
  emptyBodySchema,
  idParamsSchema,
  listQuerySchema,
  noQuerySchema,
  readAllBodySchema,
} from "./notifications.schema";

// /api/notifications (design notification-center 2). Thứ tự: noStore ĐẦU TIÊN (mọi response, kể cả
// 4xx, không được cache) → requireAuth (mọi vai trò, không requireRole) → [readLimiter] → validate →
// controller. Không có demoGuard: tài khoản demo được đánh dấu đã đọc (BR-14). Không route nào nhận nội
// dung thông báo (BR-06). Nhận limiter làm tham số để test dựng router với hạn mức nhỏ.
export type NotificationsLimiters = {
  readLimiter?: RequestHandler;
  accountLimiter?: RequestHandler;
};

// Đường dẫn không khớp → 404 ngay (cùng body với notFoundHandler chung)
const unmatched: RequestHandler = (req, _res, next) => {
  next(notFound(`Không có route ${req.method} ${req.originalUrl.split("?")[0] ?? ""}`));
};

export const createNotificationsRouter = ({
  readLimiter = defaultReadLimiter,
  accountLimiter = defaultAccountLimiter,
}: NotificationsLimiters = {}) => {
  const router = Router();
  router.use(noStore, requireAuth, markSharedAccount, accountLimiter);

  router.get("/", validate(listQuerySchema, "query"), controller.list);
  router.get("/unread-count", validate(noQuerySchema, "query"), controller.unreadCount);
  router.post("/read-all", readLimiter, validate(readAllBodySchema), controller.markAllRead);
  router.patch(
    "/:id/read",
    readLimiter,
    validate(idParamsSchema, "params"),
    validate(emptyBodySchema),
    controller.markRead,
  );

  router.use(unmatched);
  return router;
};

export const notificationsRouter = createNotificationsRouter();
