import sharp from "sharp";
import { AppError } from "../errors";
import { MediaPurpose } from "../../generated/prisma/enums";
import { MEDIA_LIMITS, MEDIA_PROFILES, type MediaProfile } from "./mediaLimits";
import { IMAGE_INSPECT_MESSAGES } from "./mediaMessages";

// Kiểm file ảnh theo NỘI DUNG và mã hoá lại (media-upload design 2.3, BR-02, BR-03). Không tin tên
// file hay MIME của client. Thứ tự: chữ ký đầu file → giải mã header bằng sharp (định dạng, ảnh động)
// → kích thước sau khi xoay theo EXIF → mã hoá lại WebP (xoay, bỏ metadata, cạnh dài ≤ 2560).
// Byte gốc KHÔNG BAO GIỜ được lưu.

sharp.cache(false);
sharp.concurrency(1);

export const MEDIA_ERRORS = {
  unsupportedType: () =>
    new AppError(415, "MEDIA_UNSUPPORTED_TYPE", IMAGE_INSPECT_MESSAGES.unsupportedType),
  tooLarge: () =>
    new AppError(422, "MEDIA_DIMENSIONS_TOO_LARGE", IMAGE_INSPECT_MESSAGES.dimensionsTooLarge),
  tooSmall: (message: string = IMAGE_INSPECT_MESSAGES.dimensionsTooSmall) =>
    new AppError(422, "MEDIA_DIMENSIONS_TOO_SMALL", message),
} as const;

type DetectedFormat = "jpeg" | "png" | "webp";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const detectFormat = (buf: Buffer): DetectedFormat | null => {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return "png";
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("latin1") === "RIFF" &&
    buf.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "webp";
  }
  return null;
};

// APNG: chunk `acTL` đứng trước chunk `IDAT` đầu tiên. Duyệt chunk, không giải mã ảnh.
const isAnimatedPng = (buf: Buffer): boolean => {
  let offset = PNG_SIGNATURE.length;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("latin1");
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    offset += 12 + length;
  }
  return false;
};

// WebP động: chunk `ANIM` hoặc cờ animation trong chunk `VP8X`
const isAnimatedWebp = (buf: Buffer): boolean => {
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const type = buf.subarray(offset, offset + 4).toString("latin1");
    const length = buf.readUInt32LE(offset + 4);
    if (type === "ANIM" || type === "ANMF") return true;
    if (type === "VP8X" && offset + 9 <= buf.length) return ((buf[offset + 8] ?? 0) & 0x02) !== 0;
    offset += 8 + length + (length % 2);
  }
  return false;
};

export type InspectedImage = {
  data: Buffer;
  width: number;
  height: number;
  bytes: number;
  format: "webp";
};

const MAX_PIXELS = MEDIA_LIMITS.maxSide * MEDIA_LIMITS.maxSide;

// Cạnh ra của ảnh cắt giữa theo tỉ lệ (account-tabs 2.4): không bao giờ phóng to, chia hết cho tỉ lệ.
const cropSize = (
  width: number,
  height: number,
  { ratioW, ratioH, maxWidth }: { ratioW: number; ratioH: number; maxWidth: number },
): { width: number; height: number } => {
  const unit = Math.floor(Math.min(maxWidth / ratioW, width / ratioW, height / ratioH));
  return { width: unit * ratioW, height: unit * ratioH };
};

// `profile` mặc định = ảnh cụm sân (test và route cũ không đổi).
export const inspectAndReencode = async (
  input: Buffer,
  profile: MediaProfile = MEDIA_PROFILES[MediaPurpose.VENUE_PHOTO],
): Promise<InspectedImage> => {
  const detected = detectFormat(input);
  if (!detected) throw MEDIA_ERRORS.unsupportedType();
  if (detected === "png" && isAnimatedPng(input)) throw MEDIA_ERRORS.unsupportedType();
  if (detected === "webp" && isAnimatedWebp(input)) throw MEDIA_ERRORS.unsupportedType();

  // Kích thước kiểm từ HEADER bằng metadata() (không giải mã pixel); chỉ khi qua các kiểm tra mới giải
  // mã, và lúc đó limitInputPixels chặn thêm một lớp (bom giải nén)
  const open = (limit: number | false) =>
    sharp(input, { failOn: "error", limitInputPixels: limit, animated: true });

  let meta: sharp.Metadata;
  try {
    meta = await open(false).metadata();
  } catch {
    throw MEDIA_ERRORS.unsupportedType();
  }
  if (meta.format !== detected || (meta.pages ?? 1) > 1) throw MEDIA_ERRORS.unsupportedType();
  const rawWidth = meta.width;
  const rawHeight = meta.height;
  if (!rawWidth || !rawHeight) throw MEDIA_ERRORS.unsupportedType();

  // Orientation 5–8: ảnh hiển thị bị xoay 90°, rộng / cao đổi chỗ
  const swapped = (meta.orientation ?? 1) >= 5;
  const width = swapped ? rawHeight : rawWidth;
  const height = swapped ? rawWidth : rawHeight;
  if (
    width > MEDIA_LIMITS.maxSide ||
    height > MEDIA_LIMITS.maxSide ||
    rawWidth * rawHeight > MAX_PIXELS
  ) {
    throw MEDIA_ERRORS.tooLarge();
  }
  if (width < profile.minWidth || height < profile.minHeight) {
    throw MEDIA_ERRORS.tooSmall(profile.tooSmallMessage);
  }

  try {
    // timeout: ảnh giải mã quá chậm (ảnh dị dạng) bị cắt sau MEDIA_LIMITS.sharpTimeoutSeconds, lỗi rơi vào
    // catch bên dưới → 415 như mọi ảnh không xử lý được (không thêm mã lỗi mới cho web)
    const pipeline = open(MAX_PIXELS)
      .timeout({ seconds: MEDIA_LIMITS.sharpTimeoutSeconds })
      .rotate();
    const resized =
      profile.resize.kind === "inside"
        ? pipeline.resize({
            width: profile.resize.maxSide,
            height: profile.resize.maxSide,
            fit: "inside",
            withoutEnlargement: true,
          })
        : pipeline.resize({
            ...cropSize(width, height, profile.resize),
            fit: "cover",
            position: "centre",
          });
    const { data, info } = await resized
      .webp({ quality: MEDIA_LIMITS.webpQuality })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, bytes: data.length, format: "webp" };
  } catch {
    throw MEDIA_ERRORS.unsupportedType();
  }
};
