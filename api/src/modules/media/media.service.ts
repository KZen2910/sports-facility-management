import { randomUUID } from "node:crypto";
import { MediaPurpose, MediaStatus } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import { inspectAndReencode, MEDIA_ERRORS } from "../../lib/media/imageInspect";
import type { ImageStorage } from "../../lib/media/imageStorage";
import { StorageError } from "../../lib/media/imageStorage";
import { mediaDisplayUrl } from "../../lib/media/mediaDisplayUrl";
import { MEDIA_LIMITS, MEDIA_PROFILES } from "../../lib/media/mediaLimits";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { MEDIA_MESSAGES } from "./media.messages";

// Dùng chung cho mọi loại ảnh (BR-10): ảnh cụm sân, avatar, ảnh bìa hồ sơ (account-tabs) chỉ khác
// `purpose` (hồ sơ kiểm / cắt / transform theo MEDIA_PROFILES) và quy tắc quyền ở route.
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

const storageFailed = () => new AppError(502, "MEDIA_STORAGE_FAILED", MEDIA_MESSAGES.storageFailed);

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
  const image = await inspectAndReencode(file, MEDIA_PROFILES[purpose]);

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
    // TIMEOUT: yêu cầu upload có thể vẫn hoàn tất ở phía dịch vụ ảnh sau khi ta bỏ chờ. Xoá dòng lúc
    // này sẽ để lại file mồ côi không ai theo dõi, nên GIỮ dòng UPLOADING; job dọn (UPLOADING > 1 giờ)
    // xoá theo key, `not_found` coi là xong. Lỗi khác (dịch vụ trả lỗi rõ ràng, file không lên) → xoá dòng.
    const timedOut = err instanceof StorageError && err.kind === "TIMEOUT";
    if (!timedOut) {
      await prisma.mediaAsset.deleteMany({ where: { id: row.id } }).catch((cleanupErr: unknown) => {
        // Dòng UPLOADING còn lại sẽ được job dọn xử lý sau 1 giờ; chỉ log TÊN lỗi, không log message
        logger.warn(
          {
            event: "media.storage",
            op: "cleanup",
            mediaId: row.id,
            causeName: cleanupErr instanceof Error ? cleanupErr.name : "unknown",
          },
          "media.storage dọn dòng UPLOADING lỗi",
        );
      });
    }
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
    url: mediaDisplayUrl(row.url, purpose),
    width: image.width,
    height: image.height,
    bytes: image.bytes,
    format: image.format,
  };
};
