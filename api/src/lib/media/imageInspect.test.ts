import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  animatedGif,
  animatedWebp,
  apng,
  gifImage,
  heicHeader,
  jpegImage,
  jpegWithExif,
  padTo,
  pdfFile,
  pngBomb,
  pngImage,
  svgImage,
  webpImage,
} from "../../../test/mediaFixtures";
import { AppError } from "../errors";
import { inspectAndReencode } from "./imageInspect";

// media-upload TC-683..TC-690, TC-693, TC-697, TC-698: kiểm file theo nội dung và mã hoá lại.

const codeOf = async (buf: Buffer): Promise<string> => {
  try {
    await inspectAndReencode(buf);
  } catch (err) {
    if (err instanceof AppError) return err.code;
    throw err;
  }
  return "OK";
};

describe("inspectAndReencode: ảnh hợp lệ", () => {
  it("TC-680..682: JPEG / PNG / WebP → WebP", async () => {
    for (const buf of [await jpegImage(), await pngImage(1200, 800), await webpImage(1200, 800)]) {
      const out = await inspectAndReencode(buf);
      expect(out.format).toBe("webp");
      expect((await sharp(out.data).metadata()).format).toBe("webp");
      expect(out.bytes).toBe(out.data.length);
    }
  });

  it("TC-683: bỏ EXIF, GPS, tên máy ảnh", async () => {
    const input = await jpegWithExif(1600, 1000);
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await inspectAndReencode(input);
    const meta = await sharp(out.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    const text = out.data.toString("latin1");
    expect(text).not.toContain("TestCamMaker");
    expect(text).not.toContain("SecretModelX");
    expect(text).not.toContain("GPS");
  });

  it("TC-684: cạnh dài thu về 2560, không phóng to ảnh nhỏ", async () => {
    const big = await inspectAndReencode(await jpegImage(5000, 3000));
    expect(big.width).toBe(2560);
    expect(big.height).toBe(Math.round((3000 * 2560) / 5000));
    const small = await inspectAndReencode(await jpegImage(1000, 700));
    expect([small.width, small.height]).toEqual([1000, 700]);
    const meta = await sharp(big.data).metadata();
    expect([meta.width, meta.height]).toEqual([big.width, big.height]);
  });

  it("TC-685: ảnh dọc điện thoại 4032×3024 + orientation 6 → xoay thật, cạnh dài ≤ 2560", async () => {
    const out = await inspectAndReencode(await jpegWithExif(4032, 3024, 6));
    expect(out.height).toBe(2560);
    expect(out.width).toBe(Math.round((3024 * 2560) / 4032));
    expect((await sharp(out.data).metadata()).orientation).toBeUndefined();
  });

  it("TC-688: biên nhỏ 800×500 nhận; 799×500 và 800×499 → TOO_SMALL", async () => {
    expect(await codeOf(await jpegImage(800, 500))).toBe("OK");
    expect(await codeOf(await jpegImage(799, 500))).toBe("MEDIA_DIMENSIONS_TOO_SMALL");
    expect(await codeOf(await jpegImage(800, 499))).toBe("MEDIA_DIMENSIONS_TOO_SMALL");
  });

  it("TC-686: ảnh dọc 600×1000 → TOO_SMALL (TQ-2: rộng ≥ 800 và cao ≥ 500)", async () => {
    expect(await codeOf(await jpegImage(600, 1000))).toBe("MEDIA_DIMENSIONS_TOO_SMALL");
  });

  it("TC-687: kiểm kích thước sau khi xoay theo EXIF, không theo pixel thô", async () => {
    // (a) 1000×600 + orientation 6 → hiển thị 600×1000 → quá nhỏ
    expect(await codeOf(await jpegWithExif(1000, 600, 6))).toBe("MEDIA_DIMENSIONS_TOO_SMALL");
    // (b) 500×1000 + orientation 6 → hiển thị 1000×500 → nhận
    expect(await codeOf(await jpegWithExif(500, 1000, 6))).toBe("OK");
  });

  it("TC-689: biên lớn 6000×800 nhận; 6001×800 và 800×6001 → TOO_LARGE", async () => {
    const ok = await inspectAndReencode(await jpegImage(6000, 800));
    expect(ok.width).toBeLessThanOrEqual(2560);
    expect(await codeOf(await jpegImage(6001, 800))).toBe("MEDIA_DIMENSIONS_TOO_LARGE");
    expect(await codeOf(await jpegImage(800, 6001))).toBe("MEDIA_DIMENSIONS_TOO_LARGE");
  });

  it("TC-690: bom giải nén 20000×20000 bị từ chối nhanh từ header, không giải mã", async () => {
    const began = Date.now();
    expect(await codeOf(pngBomb())).toBe("MEDIA_DIMENSIONS_TOO_LARGE");
    expect(Date.now() - began).toBeLessThan(2000);
    // vẫn xử lý được ảnh hợp lệ kế tiếp
    expect(await codeOf(await jpegImage())).toBe("OK");
  });

  it("TC-693: JPEG nối <script> và byte ZIP vào cuối → file lưu là WebP mới, không chứa chúng", async () => {
    const evil = Buffer.concat([
      await jpegImage(),
      Buffer.from("<script>alert(1)</script>"),
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    ]);
    const out = await inspectAndReencode(evil);
    const text = out.data.toString("latin1");
    expect(text).not.toContain("<script");
    expect(text.startsWith("RIFF")).toBe(true);
    expect(out.data.subarray(0, 2).toString("latin1")).not.toBe("PK");
  });

  it("đệm đuôi cho đúng 5 MB vẫn xử lý được", async () => {
    expect(await codeOf(padTo(await jpegImage(), 5 * 1024 * 1024))).toBe("OK");
  });
});

describe("inspectAndReencode: từ chối theo nội dung", () => {
  it.each([
    ["GIF", gifImage],
    ["SVG", async () => svgImage()],
    ["HEIC", async () => heicHeader()],
    ["PDF", async () => pdfFile()],
    ["APNG", apng],
    ["WebP động", animatedWebp],
    ["GIF động", animatedGif],
  ])("TC-694..697: %s → 415 MEDIA_UNSUPPORTED_TYPE", async (_name, make) => {
    expect(await codeOf(await make())).toBe("MEDIA_UNSUPPORTED_TYPE");
  });

  it("TC-698: chữ ký đúng nhưng thân hỏng / cắt cụt / rỗng → 415, không 500", async () => {
    const jpeg = await jpegImage();
    const webp = await webpImage(1200, 800);
    const png = await pngImage(1200, 800);
    const cases: Buffer[] = [
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("rac ruoi khong phai anh")]),
      jpeg.subarray(0, 40),
      Buffer.concat([
        Buffer.from("RIFF"),
        Buffer.alloc(4),
        Buffer.from("WEBP"),
        Buffer.alloc(30, 7),
      ]),
      webp.subarray(0, 30),
      png.subarray(0, 50),
      Buffer.alloc(0),
    ];
    for (const buf of cases) expect(await codeOf(buf)).toBe("MEDIA_UNSUPPORTED_TYPE");
  });

  it("định dạng giải mã khác chữ ký (PNG đặt chữ ký JPEG) → 415", async () => {
    const png = await pngImage(1200, 800);
    const fake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), png.subarray(3)]);
    expect(await codeOf(fake)).toBe("MEDIA_UNSUPPORTED_TYPE");
  });
});
