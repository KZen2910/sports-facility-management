import { env } from "../../config/env";
import { createCloudinaryStorage } from "./cloudinaryStorage";
import { createFakeStorage } from "./fakeStorage";
import type { ImageStorage } from "./imageStorage";

// Chọn lớp lưu ảnh (design 3.3):
//   NODE_ENV=test           → bản giả trong bộ nhớ (KHÔNG BAO GIỜ gọi Cloudinary thật)
//   đủ 3 biến Cloudinary    → Cloudinary
//   không có biến nào       → null (MEDIA_DISABLED); thiếu một phần đã bị envSchema chặn khi khởi động
export const testFakeStorage = createFakeStorage();

export const createImageStorage = (
  source: Pick<
    typeof env,
    "NODE_ENV" | "CLOUDINARY_CLOUD_NAME" | "CLOUDINARY_API_KEY" | "CLOUDINARY_API_SECRET"
  >,
): ImageStorage | null => {
  if (source.NODE_ENV === "test") return testFakeStorage;
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey } = source;
  const apiSecret = source.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return createCloudinaryStorage({ cloudName, apiKey, apiSecret });
};

export const imageStorage: ImageStorage | null = createImageStorage(env);
export type { ImageStorage } from "./imageStorage";
