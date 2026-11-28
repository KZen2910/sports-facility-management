import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Đợt 4, mục 4.8: chuyển động nhẹ chỉ bằng CSS và luôn tắt khi prefers-reduced-motion: reduce.
// Đọc mã nguồn vì Vitest không tính CSS.

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(path.join(srcDir, file), "utf8");

describe("chuyển động nhẹ", () => {
  it("page-enter (hiện mờ dần 150ms) nằm trong prefers-reduced-motion: no-preference", () => {
    const css = read("app/globals.css");
    const block = /@utility page-enter \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(block).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(block).toContain("150ms");
  });

  it("thẻ cụm sân nhấc nhẹ và ảnh phóng 1.03 chỉ khi không giảm chuyển động", () => {
    const card = read("features/browse/components/venue-card.tsx");
    expect(card).toContain("motion-safe:hover:-translate-y-0.5");
    expect(card).toContain("motion-safe:group-hover:scale-[1.03]");
    expect(card).not.toMatch(/(?<!motion-safe:)group-hover:scale-/);
  });

  it("nút có hiệu ứng nhấn scale 0.98 chỉ khi không giảm chuyển động", () => {
    const button = read("components/ui/button.tsx");
    expect(button).toContain("motion-safe:active:not-aria-[haspopup]:scale-[0.98]");
  });

  it("trang riêng tư dùng page-enter qua PAGE_SPACING, trang công khai thì không", () => {
    expect(read("components/layout/page-header.tsx")).toContain('PAGE_SPACING = "page-enter ');
    expect(read("app/page.tsx")).not.toContain("page-enter");
    expect(read("app/venues/[slug]/page.tsx")).not.toContain("page-enter");
  });
});
