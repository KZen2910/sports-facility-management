import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { MediaPurpose, Role } from "../../generated/prisma/enums";
import { createDemoCheck, createDemoReadonlyGuard } from "../../lib/demoGuard";
import { drainThenFail } from "../../lib/drainBody";
import { noStore } from "../../lib/http";
import { imageStorage as defaultStorage } from "../../lib/media";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { type MediaLock, mediaLock as defaultLock } from "../media/media.lock";
import { MEDIA_MESSAGES } from "../media/media.messages";
import { createImageUploadChain } from "../media/media.routes";
import {
  createRemoveHandler,
  createStatusHandler,
  createUploadHandler,
} from "./me.media.controller";
import { profileMediaLimiter as defaultLimiter } from "./me.media.rateLimit";

// /api/me/media – ảnh đại diện và ảnh bìa (account-tabs design 2.3 – 2.5). Thứ tự middleware là quy tắc:
//   noStore → requireAuth → [cover: requireRole(ADMIN, STAFF)] → demoGuard → requireMediaEnabled →
//   limiter → lock → hạn body → đọc multipart → controller → drainThenFail
// 401 / 403 / demo / chưa bật KHÔNG đọc body, không tốn lượt rate limit, không gọi kho ảnh. Loại ảnh
// lấy từ ĐƯỜNG DẪN (2 route tường minh); không có đầu vào mediaId / URL.
// `lock` dùng chung instance với ảnh cụm sân: trần RAM của sharp tính chung mọi loại ảnh.
export type ProfileMediaRouterOptions = {
  limiter?: RequestHandler;
  lock?: MediaLock;
  storage?: ImageStorage | null;
  demoGuard?: RequestHandler;
  isDemo?: (userId: number) => Promise<boolean>;
  bodyTimeoutMs?: number;
  storageTimeoutMs?: number;
};

export const createProfileMediaRouter = ({
  limiter = defaultLimiter,
  lock = defaultLock,
  storage = defaultStorage,
  demoGuard = createDemoReadonlyGuard(env.DEMO_READONLY_EMAILS, MEDIA_MESSAGES.demoReadonly),
  isDemo = createDemoCheck(env.DEMO_READONLY_EMAILS),
  bodyTimeoutMs = MEDIA_LIMITS.bodyTimeoutMs,
  storageTimeoutMs,
}: ProfileMediaRouterOptions = {}) => {
  const deps = { storage, isDemo, ...(storageTimeoutMs === undefined ? {} : { storageTimeoutMs }) };
  const uploadChain = createImageUploadChain({ limiter, lock, storage, demoGuard, bodyTimeoutMs });
  const coverOnly = requireRole(Role.ADMIN, Role.STAFF);

  const router = Router();
  router.use(noStore, requireAuth);
  router.get("/status", createStatusHandler(deps));
  router.post("/avatar", ...uploadChain, createUploadHandler(MediaPurpose.USER_AVATAR, deps));
  router.delete("/avatar", demoGuard, limiter, createRemoveHandler(MediaPurpose.USER_AVATAR));
  router.post(
    "/cover",
    coverOnly,
    ...uploadChain,
    createUploadHandler(MediaPurpose.PROFILE_COVER, deps),
  );
  router.delete(
    "/cover",
    coverOnly,
    demoGuard,
    limiter,
    createRemoveHandler(MediaPurpose.PROFILE_COVER),
  );
  router.use(drainThenFail);
  return router;
};

export const profileMediaRouter = createProfileMediaRouter();
