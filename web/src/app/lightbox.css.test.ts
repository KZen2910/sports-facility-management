import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";
import { LIGHTBOX_CONTENT, LIGHTBOX_OVERLAY } from "@/features/browse/lightbox/lightbox-layout";

// venue-lightbox: TC-1483 (CSS ẩn toast + z-index), TC-1484 (tương phản AA).

const css = readFileSync(join(__dirname, "globals.css"), "utf8").replace(/\r\n/g, "\n");

describe("globals.css cho khung xem ảnh", () => {
  it("TC-1483: ẩn toast của sonner khi [data-lightbox] có mặt", () => {
    expect(css).toMatch(
      /html:has\(\[data-lightbox\]\)\s+\[data-sonner-toaster\]\s*\{\s*visibility:\s*hidden;\s*\}/,
    );
  });

  it("TC-1483: z-index khung xem (100) cao hơn mọi lớp khác của app trong globals.css và nguồn", () => {
    expect(LIGHTBOX_OVERLAY).toContain("z-[100]");
    expect(LIGHTBOX_CONTENT).toContain("z-[100]");
    // Mọi z-index khác trong nguồn (tuyết, nút chat, khung chat, bong bóng hướng dẫn, thanh tải) < 100.
    // Bỏ file test, file của khung xem, skip-link (chỉ hiện khi focus, nằm trên cùng có chủ đích).
    const zs: number[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (
          /\.(tsx?|css)$/.test(entry.name) &&
          !/\.test\./.test(entry.name) &&
          !full.includes(join("browse", "lightbox")) &&
          !full.includes("venue-photo-viewer") &&
          !full.includes("skip-link")
        ) {
          const text = readFileSync(full, "utf8");
          for (const m of text.matchAll(/\bz-\[?(\d+)\]?|z-index:\s*(\d+)/g)) {
            const z = Number(m[1] ?? m[2]);
            if (z < 1000) zs.push(z); // bỏ 999999999 của sonner (đã ẩn bằng CSS riêng)
          }
        }
      }
    };
    walk(join(__dirname, ".."));
    expect(zs.length).toBeGreaterThan(5);
    expect(Math.max(...zs)).toBeLessThan(100);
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
