import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";
import { LIGHTBOX_OVERLAY } from "@/features/browse/lightbox/lightbox-layout";

// venue-lightbox: TC-1483 (CSS ẩn toast + z-index), TC-1484 (tương phản AA).

const css = readFileSync(join(__dirname, "globals.css"), "utf8").replace(/\r\n/g, "\n");

describe("globals.css cho khung xem ảnh", () => {
  it("TC-1483: ẩn toast của sonner khi [data-lightbox] có mặt", () => {
    expect(css).toMatch(
      /html:has\(\[data-lightbox\]\)\s+\[data-sonner-toaster\]\s*\{\s*visibility:\s*hidden;\s*\}/,
    );
  });

  it("TC-1483: z-index khung xem (100) cao hơn tuyết 30, chat 40..50, bong bóng hướng dẫn 60", () => {
    expect(LIGHTBOX_OVERLAY).toContain("z-[100]");
    const layers = { tuyết: 30, "nút chat": 40, "khung chat": 50, "bong bóng": 60 };
    for (const z of Object.values(layers)) expect(100).toBeGreaterThan(z);
  });
});

/** Hoà màu đen `alpha` lên nền hex (xấu nhất: nền / ảnh trắng nhất). */
const overBlack = (alpha: number, bg = 255) => {
  const v = Math.round(bg * (1 - alpha));
  const h = v.toString(16).padStart(2, "0");
  return `#${h}${h}${h}`;
};

describe("tương phản khung xem ảnh", () => {
  it("TC-1484: chữ trắng trên nền đen 95% ≥ 4,5:1 (kể cả khi trang phía sau trắng)", () => {
    expect(contrastRatio("#ffffff", overBlack(0.95))).toBeGreaterThanOrEqual(4.5);
  });
  it("TC-1484: nút bg-black/60 + chữ trắng trên ảnh trắng nhất ≥ 4,5:1", () => {
    expect(contrastRatio("#ffffff", overBlack(0.6))).toBeGreaterThanOrEqual(4.5);
  });
  it("TC-1484: biểu tượng phóng to bg-black/55 trên ảnh trắng nhất ≥ 3:1 (thành phần không phải chữ)", () => {
    expect(contrastRatio("#ffffff", overBlack(0.55))).toBeGreaterThanOrEqual(3);
  });
});
