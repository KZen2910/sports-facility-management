import type { RequestHandler } from "express";
import { MediaPurpose } from "../../generated/prisma/enums";
import { AppError, unauthorized } from "../../lib/errors";
import { takeInFlightLock } from "../../lib/inFlightLock";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { logUpload } from "./media.log";
import { MEDIA_MESSAGES, MEDIA_STATUS_LIMITS, type MediaStatusBody } from "./media.messages";
import { uploadImage } from "./media.service";

export type MediaDeps = {
  storage: ImageStorage | null;
  isDemo: (userId: number) => Promise<boolean>;
  storageTimeoutMs?: number;
};

// GET /api/admin/media/status (design 2.2). Không trả tên dịch vụ / cloud name.
export const createStatusHandler =
  ({ storage, isDemo }: MediaDeps): RequestHandler =>
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const demo = storage === null ? false : await isDemo(req.user.id);
    const reason = storage === null ? "DISABLED" : demo ? "DEMO_READONLY" : null;
    const data: MediaStatusBody = {
      uploadEnabled: reason === null,
      reason,
      limits: MEDIA_STATUS_LIMITS,
    };
    res.json({ data });
  };

// POST /api/admin/media/venue-photos (design 2.3). Nhận quyền sở hữu khoá "đang xử lý ảnh" ngay đầu
// và nhả trong finally sau khi việc đã xong.
export const createVenuePhotoHandler =
  ({ storage, storageTimeoutMs }: MediaDeps): RequestHandler =>
  async (req, res) => {
    const release = takeInFlightLock(res);
    const userId = req.user?.id ?? null;
    const buffer = req.file?.buffer;
    try {
      if (!req.user) throw unauthorized();
      // Chưa bật dịch vụ đã bị requireMediaEnabled chặn ở route; thiếu file → 400, không phải 401
      if (!storage) throw new AppError(503, "MEDIA_DISABLED", MEDIA_MESSAGES.disabled);
      if (!buffer) throw new AppError(400, "MEDIA_FILE_REQUIRED", MEDIA_MESSAGES.fileRequired);
      const data = await uploadImage({
        file: buffer,
        userId: req.user.id,
        purpose: MediaPurpose.VENUE_PHOTO,
        storage,
        ...(storageTimeoutMs === undefined ? {} : { storageTimeoutMs }),
      });
      logUpload({
        userId,
        mediaId: data.mediaId,
        bytesIn: buffer.length,
        bytesOut: data.bytes,
        result: "OK",
      });
      res.status(201).json({ data });
    } catch (err) {
      logUpload({
        userId,
        ...(buffer ? { bytesIn: buffer.length } : {}),
        result: err instanceof AppError ? err.code : "INTERNAL_ERROR",
      });
      throw err;
    } finally {
      release();
    }
  };
