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
