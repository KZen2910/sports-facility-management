import type { MediaPurpose } from "../../generated/prisma/enums";

// Giới hạn ảnh tải lên (media-upload design 2.2, 2.3). MỘT nguồn sự thật cho API và /status.

export const MEDIA_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  // Phần dư của multipart (ranh giới, header phần) so với file: Content-Length lớn hơn mức này → 413 ngay
  multipartOverheadBytes: 64 * 1024,
  minWidth: 800,
  minHeight: 500,
  maxSide: 6000,
  // Ảnh lưu lại: cạnh dài tối đa
  storedMaxSide: 2560,
  webpQuality: 85,
  // Hạn xử lý ảnh của sharp (giải mã + mã hoá lại); quá hạn → coi là ảnh không xử lý được
  sharpTimeoutSeconds: 15,
  accept: ["image/jpeg", "image/png", "image/webp"],
  bodyTimeoutMs: 30_000,
  storageTimeoutMs: 20_000,
  userLimit: 30,
  windowMs: 15 * 60_000,
  maxConcurrent: 2,
} as const;

// Biến thể hiển thị duy nhất (design 3.4): 16:10 cắt giữa như ảnh mẫu 1600×1000
export const DISPLAY_TRANSFORM = "c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto";

// Hồ sơ kiểm / lưu / hiển thị theo loại ảnh (account-tabs design 2.4). MỘT nguồn sự thật cho
// inspectAndReencode, /status và mediaDisplayUrl. Các bước chung (chữ ký, ảnh động, 6000 px, 36 MP,
// bỏ EXIF, WebP q85, timeout) nằm ở MEDIA_LIMITS.
export type MediaProfile = {
  minWidth: number;
  minHeight: number;
  // "inside": giữ tỉ lệ, cạnh dài ≤ maxSide. "crop": cắt giữa theo tỉ lệ rộng:cao, tối đa maxWidth.
  resize:
    | { kind: "inside"; maxSide: number }
    | { kind: "crop"; ratioW: number; ratioH: number; maxWidth: number };
  transform: string;
  tooSmallMessage: string;
};

export const MEDIA_PROFILES: Record<MediaPurpose, MediaProfile> = {
  VENUE_PHOTO: {
    minWidth: MEDIA_LIMITS.minWidth,
    minHeight: MEDIA_LIMITS.minHeight,
    resize: { kind: "inside", maxSide: MEDIA_LIMITS.storedMaxSide },
    transform: DISPLAY_TRANSFORM,
    tooSmallMessage: "Ảnh quá nhỏ (tối thiểu 800×500 px)",
  },
  USER_AVATAR: {
    minWidth: 256,
    minHeight: 256,
    resize: { kind: "crop", ratioW: 1, ratioH: 1, maxWidth: 512 },
    transform: "c_fill,g_center,ar_1:1,w_256,f_auto,q_auto",
    tooSmallMessage: "Ảnh quá nhỏ (tối thiểu 256×256 px)",
  },
  PROFILE_COVER: {
    minWidth: 1200,
    minHeight: 400,
    resize: { kind: "crop", ratioW: 3, ratioH: 1, maxWidth: 1800 },
    transform: "c_fill,g_center,ar_3:1,w_1500,f_auto,q_auto",
    tooSmallMessage: "Ảnh quá nhỏ (tối thiểu 1200×400 px)",
  },
};
