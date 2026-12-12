import sharp from "sharp";
import { describe, expect, it } from "vitest";

// TC-765: sharp nạp được bản dựng sẵn của nền tảng (Windows dev, Linux CI, linuxmusl trong Docker)
describe("sharp smoke", () => {
  it("có phiên bản và mã hoá lại được một ảnh nhỏ sang WebP", async () => {
    expect(sharp.versions.sharp).toBeTruthy();
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .png()
      .toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    expect((await sharp(webp).metadata()).format).toBe("webp");
  });
});
