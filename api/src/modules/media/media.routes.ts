import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { createDemoCheck, createDemoReadonlyGuard } from "../../lib/demoGuard";
import { drainThenFail } from "../../lib/drainBody";
import { AppError } from "../../lib/errors";
import { noStore } from "../../lib/http";
import { imageStorage as defaultStorage } from "../../lib/media";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { createStatusHandler, createVenuePhotoHandler } from "./media.controller";
import { type MediaLock, mediaLock as defaultLock } from "./media.lock";
import { MEDIA_MESSAGES } from "./media.messages";
import { mediaLimiter as defaultLimiter } from "./media.rateLimit";
import { readImageUpload, startBodyDeadline } from "./media.reader";

// /api/admin/media – tải ảnh (media-upload design 2.2, 2.3). Thứ tự middleware là quy tắc:
//   noStore → requireAuth → requireRole(ADMIN) → demoGuard → requireMediaEnabled → limiter → lock
//   → hạn body → đọc multipart → controller → drainThenFail
// 401 / 403 / demo / chưa bật KHÔNG đọc body và không tốn lượt rate limit.
// Nhận limiter / khoá / kho ảnh làm tham số để test dựng router với giá trị nhỏ.
export type MediaRouterOptions = {
  limiter?: RequestHandler;
  lock?: MediaLock;
  storage?: ImageStorage | null;
  demoGuard?: RequestHandler;
  isDemo?: (userId: number) => Promise<boolean>;
  bodyTimeoutMs?: number;
  storageTimeoutMs?: number;
};

export const createAdminMediaRouter = ({
  limiter = defaultLimiter,
  lock = defaultLock,
  storage = defaultStorage,
  demoGuard = createDemoReadonlyGuard(env.DEMO_READONLY_EMAILS, MEDIA_MESSAGES.demoReadonly),
  isDemo = createDemoCheck(env.DEMO_READONLY_EMAILS),
  bodyTimeoutMs = MEDIA_LIMITS.bodyTimeoutMs,
  storageTimeoutMs,
}: MediaRouterOptions = {}) => {
  const deps = { storage, isDemo, ...(storageTimeoutMs === undefined ? {} : { storageTimeoutMs }) };
  const requireMediaEnabled: RequestHandler = (_req, _res, next) => {
    if (storage === null) return next(new AppError(503, "MEDIA_DISABLED", MEDIA_MESSAGES.disabled));
    next();
  };

  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  router.get("/status", createStatusHandler(deps));
  router.post(
    "/venue-photos",
    demoGuard,
    requireMediaEnabled,
    limiter,
    lock.middleware,
    startBodyDeadline(bodyTimeoutMs),
    readImageUpload,
    createVenuePhotoHandler(deps),
  );
  router.use(drainThenFail);
  return router;
};

export const adminMediaRouter = createAdminMediaRouter();
