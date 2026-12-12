import { randomUUID } from "node:crypto";
import { MediaPurpose, MediaStatus } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import { inspectAndReencode, MEDIA_ERRORS } from "../../lib/media/imageInspect";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { StorageError } from "../../lib/media/imageStorage";
import { mediaDisplayUrl } from "../../lib/media/mediaDisplayUrl";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";

// Dùng chung cho mọi loại ảnh (BR-10): venue-photos hôm nay, avatar / ảnh bìa hồ sơ của account-tabs
// sau này chỉ khác `purpose` và quy tắc quyền ở route.
const PURPOSE_FOLDER: Record<MediaPurpose, string> = {
  VENUE_PHOTO: "venue-photo",
  USER_AVATAR: "user-avatar",
  PROFILE_COVER: "profile-cover",
};

export type UploadedImage = {
  mediaId: number;
  url: string;
  width: number;
  height: number;
  bytes: number;
  format: "webp";
};

export type UploadImageInput = {
  file: Buffer;
  userId: number;
  purpose: MediaPurpose;
  storage: ImageStorage;
  storageTimeoutMs?: number;
};

const storageFailed = () =>
  new AppError(502, "MEDIA_STORAGE_FAILED", "Không tải được ảnh, vui lòng thử lại");

// Sơ đồ 2.7: kiểm + mã hoá lại → INSERT UPLOADING → upload → UPDATE PENDING. INSERT TRƯỚC upload để
// file nào lên Cloudinary cũng có dòng theo dõi (job dọn xoá theo key nếu tiến trình chết giữa chừng).
export const uploadImage = async ({
  file,
  userId,
  purpose,
  storage,
  storageTimeoutMs = MEDIA_LIMITS.storageTimeoutMs,
}: UploadImageInput): Promise<UploadedImage> => {
  if (file.length === 0) throw MEDIA_ERRORS.unsupportedType(); // BA-4: file 0 byte → 415
  const image = await inspectAndReencode(file);

  const storageKey = `${env.MEDIA_FOLDER}/${PURPOSE_FOLDER[purpose]}/${randomUUID()}`;
  const row = await prisma.mediaAsset.create({
    data: {
      purpose,
      status: MediaStatus.UPLOADING,
      provider: storage.provider,
      storageKey,
      url: storage.originalUrl(storageKey),
      width: image.width,
      height: image.height,
      bytes: image.bytes,
      format: image.format,
      uploadedById: userId,
    },
    select: { id: true, url: true },
  });

  try {
    await storage.upload(storageKey, image.data, { timeoutMs: storageTimeoutMs });
  } catch (err) {
    // Chỉ log mã HTTP + tên lỗi, không message của SDK (có thể chứa chữ ký / khoá)
    logger.warn(
      {
        event: "media.storage",
        op: "upload",
        mediaId: row.id,
        ...(err instanceof StorageError
          ? { kind: err.kind, httpCode: err.httpCode, causeName: err.causeName }
          : { causeName: err instanceof Error ? err.name : "unknown" }),
      },
      "media.storage upload lỗi",
    );
    await prisma.mediaAsset.deleteMany({ where: { id: row.id } }).catch(() => undefined);
    throw storageFailed();
  }

  const promoted = await prisma.mediaAsset.updateMany({
    where: { id: row.id, status: MediaStatus.UPLOADING },
    data: { status: MediaStatus.PENDING },
  });
  // Dòng đã bị job dọn lấy mất giữa chừng (UPLOADING quá 1 giờ): file có thể đã bị xoá
  if (promoted.count === 0) throw storageFailed();

  return {
    mediaId: row.id,
    url: mediaDisplayUrl(row.url),
    width: image.width,
    height: image.height,
    bytes: image.bytes,
    format: image.format,
  };
};
