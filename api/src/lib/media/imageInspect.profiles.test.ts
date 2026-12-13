import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { jpegImage, jpegWithExif, pngImage } from "../../../test/mediaFixtures";
import { MediaPurpose } from "../../generated/prisma/enums";
import { AppError } from "../errors";
import { inspectAndReencode } from "./imageInspect";
import { mediaDisplayUrl } from "./mediaDisplayUrl";
import { MEDIA_PROFILES } from "./mediaLimits";

// account-tabs BE-2 (TC-873..876): hồ sơ kiểm / cắt ảnh theo loại. Hồ sơ mặc định (ảnh cụm sân) đã có
// test riêng ở imageInspect.test.ts và phải xanh nguyên.

const AVATAR = MEDIA_PROFILES[MediaPurpose.USER_AVATAR];
const COVER = MEDIA_PROFILES[MediaPurpose.PROFILE_COVER];

const outcome = async (buf: Buffer, profile: typeof AVATAR) => {
  try {
    await inspectAndReencode(buf, profile);
  } catch (err) {
    if (err instanceof AppError) return `${err.code}|${err.message}`;
    throw err;
  }
  return "OK";
};

const sizeOf = async (data: Buffer) => {
  const meta = await sharp(data).metadata();
  return { width: meta.width, height: meta.height };
};

describe("avatar", () => {
  it("TC-873: 255×300 và 300×255 quá nhỏ (câu theo loại); 256×256 đạt", async () => {
    const small = "MEDIA_DIMENSIONS_TOO_SMALL|Ảnh quá nhỏ (tối thiểu 256×256 px)";
    expect(await outcome(await jpegImage(255, 300), AVATAR)).toBe(small);
    expect(await outcome(await jpegImage(300, 255), AVATAR)).toBe(small);
    expect(await outcome(await jpegImage(256, 256), AVATAR)).toBe("OK");
  });

  it("TC-875: 4000×1000 → vuông 512×512; 256×256 giữ nguyên, không phóng to", async () => {
    const wide = await inspectAndReencode(await jpegImage(4000, 1000), AVATAR);
    expect(await sizeOf(wide.data)).toEqual({ width: 512, height: 512 });
    expect(wide.format).toBe("webp");
    const exact = await inspectAndReencode(await jpegImage(256, 256), AVATAR);
    expect(await sizeOf(exact.data)).toEqual({ width: 256, height: 256 });
    const odd = await inspectAndReencode(await pngImage(300, 700), AVATAR);
    expect(await sizeOf(odd.data)).toEqual({ width: 300, height: 300 });
  });

  it("TC-876: bỏ EXIF; xoay theo orientation trước khi kiểm kích thước tối thiểu", async () => {
    const out = await inspectAndReencode(await jpegWithExif(600, 600), AVATAR);
    expect((await sharp(out.data).metadata()).exif).toBeUndefined();
    // 300×200 xoay 90° = 200×300: dưới tối thiểu 256 ở chiều rộng
    expect(await outcome(await jpegWithExif(300, 200, 6), AVATAR)).toMatch(/TOO_SMALL/);
    // 400×300 xoay → 300×400: đạt, cắt vuông 300
    const rotated = await inspectAndReencode(await jpegWithExif(400, 300, 6), AVATAR);
    expect(await sizeOf(rotated.data)).toEqual({ width: 300, height: 300 });
  });
});

describe("ảnh bìa", () => {
  it("TC-874: 1199×400 và 1200×399 quá nhỏ; 1200×400 đạt", async () => {
    const small = "MEDIA_DIMENSIONS_TOO_SMALL|Ảnh quá nhỏ (tối thiểu 1200×400 px)";
    expect(await outcome(await jpegImage(1199, 400), COVER)).toBe(small);
    expect(await outcome(await jpegImage(1200, 399), COVER)).toBe(small);
    expect(await outcome(await jpegImage(1200, 400), COVER)).toBe("OK");
  });

  it("TC-875: ảnh dọc 1200×2000 → 3:1; 4000×4000 → 1800×600; 1200×400 giữ nguyên", async () => {
    const tall = await inspectAndReencode(await jpegImage(1200, 2000), COVER);
    expect(await sizeOf(tall.data)).toEqual({ width: 1200, height: 400 });
    const big = await inspectAndReencode(await jpegImage(4000, 4000), COVER);
    expect(await sizeOf(big.data)).toEqual({ width: 1800, height: 600 });
    const exact = await inspectAndReencode(await jpegImage(1200, 400), COVER);
    expect(await sizeOf(exact.data)).toEqual({ width: 1200, height: 400 });
  });
});

describe("mediaDisplayUrl theo loại", () => {
  const original = "https://res.cloudinary.com/c1/image/upload/sfm/user-avatar/abc.webp";

  it("avatar / ảnh bìa dùng transform riêng; không chèn đôi; mặc định vẫn là 16:10", () => {
    const avatar = mediaDisplayUrl(original, MediaPurpose.USER_AVATAR);
    expect(avatar).toBe(
      "https://res.cloudinary.com/c1/image/upload/c_fill,g_center,ar_1:1,w_256,f_auto,q_auto/sfm/user-avatar/abc.webp",
    );
    expect(mediaDisplayUrl(avatar, MediaPurpose.USER_AVATAR)).toBe(avatar);
    expect(mediaDisplayUrl(original, MediaPurpose.PROFILE_COVER)).toContain(
      "c_fill,g_center,ar_3:1,w_1500,f_auto,q_auto/",
    );
    expect(mediaDisplayUrl(original)).toContain("ar_16:10,w_1600");
  });
});
