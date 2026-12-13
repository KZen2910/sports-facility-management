import type { RequestHandler } from "express";
import { MediaPurpose } from "../../generated/prisma/enums";
import { AppError, unauthorized } from "../../lib/errors";
import { takeInFlightLock } from "../../lib/inFlightLock";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { MEDIA_LIMITS, MEDIA_PROFILES } from "../../lib/media/mediaLimits";
import { Role } from "../../generated/prisma/enums";
import { logUpload } from "../media/media.log";
import { MEDIA_MESSAGES, type MediaStatusReason } from "../media/media.messages";
import { type ProfileImagePurpose, removeProfileImage, setProfileImage } from "./me.media.service";

export type ProfileMediaDeps = {
  storage: ImageStorage | null;
  isDemo: (userId: number) => Promise<boolean>;
  storageTimeoutMs?: number;
};

export type ProfileMediaStatusBody = {
  uploadEnabled: boolean;
  reason: MediaStatusReason | null;
  coverAllowed: boolean;
  // Tài khoản demo (chỉ đọc), không phụ thuộc kho ảnh bật / tắt: web dùng để ẩn nút xoá / tải ảnh
  readonly: boolean;
  limits: {
    maxBytes: number;
    maxSide: number;
    accept: readonly string[];
    avatar: { minWidth: number; minHeight: number };
    cover: { minWidth: number; minHeight: number };
  };
};

const avatarProfile = MEDIA_PROFILES[MediaPurpose.USER_AVATAR];
const coverProfile = MEDIA_PROFILES[MediaPurpose.PROFILE_COVER];

// GET /api/me/media/status (design 2.3). Không trả tên dịch vụ / cloud name.
export const createStatusHandler =
  ({ storage, isDemo }: ProfileMediaDeps): RequestHandler =>
  async (req, res) => {
    if (!req.user) throw unauthorized();
    const readonly = await isDemo(req.user.id);
    const demo = storage === null ? false : readonly;
    const reason = storage === null ? "DISABLED" : demo ? "DEMO_READONLY" : null;
    const data: ProfileMediaStatusBody = {
      uploadEnabled: reason === null,
      reason,
      coverAllowed: req.user.role === Role.ADMIN || req.user.role === Role.STAFF,
      readonly,
      limits: {
        maxBytes: MEDIA_LIMITS.maxBytes,
        maxSide: MEDIA_LIMITS.maxSide,
        accept: MEDIA_LIMITS.accept,
        avatar: { minWidth: avatarProfile.minWidth, minHeight: avatarProfile.minHeight },
        cover: { minWidth: coverProfile.minWidth, minHeight: coverProfile.minHeight },
      },
    };
    res.json({ data });
  };

// POST /api/me/media/{avatar|cover}: nhận khoá "đang xử lý ảnh" ngay đầu, nhả trong finally.
export const createUploadHandler =
  (purpose: ProfileImagePurpose, { storage, storageTimeoutMs }: ProfileMediaDeps): RequestHandler =>
  async (req, res) => {
    const release = takeInFlightLock(res);
    const userId = req.user?.id ?? null;
    const buffer = req.file?.buffer;
    try {
      if (!req.user) throw unauthorized();
      if (!storage) throw new AppError(503, "MEDIA_DISABLED", MEDIA_MESSAGES.disabled);
      if (!buffer) throw new AppError(400, "MEDIA_FILE_REQUIRED", MEDIA_MESSAGES.fileRequired);
      const done = await setProfileImage({
        userId: req.user.id,
        purpose,
        file: buffer,
        storage,
        ...(storageTimeoutMs === undefined ? {} : { storageTimeoutMs }),
      });
      logUpload({
        userId,
        purpose,
        mediaId: done.mediaId,
        bytesIn: buffer.length,
        bytesOut: done.bytes,
        result: "OK",
      });
      res.json({ data: done.user });
    } catch (err) {
      logUpload({
        userId,
        purpose,
        ...(buffer ? { bytesIn: buffer.length } : {}),
        result: err instanceof AppError ? err.code : "INTERNAL_ERROR",
      });
      throw err;
    } finally {
      release();
    }
  };

// DELETE /api/me/media/{avatar|cover}: không đọc body
export const createRemoveHandler =
  (purpose: ProfileImagePurpose): RequestHandler =>
  async (req, res) => {
    if (!req.user) throw unauthorized();
    res.json({ data: await removeProfileImage(req.user.id, purpose) });
  };
