import { readFileSync, readdirSync } from "node:fs";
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

  // ux-power PR-3 (TC-191, TC-192)
  describe("chuyển trang bằng View Transitions", () => {
    const css = () => read("app/globals.css");

    it("TC-191: vt-page mờ dần, root không animation, reduced-motion 0s, page-enter chỉ là dự phòng", () => {
      const source = css();
      expect(source).toMatch(/::view-transition-old\(\.vt-page\)\s*\{[^}]*vt-fade-out/);
      expect(source).toMatch(/::view-transition-new\(\.vt-page\)\s*\{[^}]*vt-fade-in/);
      expect(source).toMatch(
        /::view-transition-old\(root\),\s*::view-transition-new\(root\)\s*\{\s*animation:\s*none;/,
      );
      const reduced =
        /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";
      expect(reduced).toContain("::view-transition-old(*)");
      expect(reduced).toContain("::view-transition-new(*)");
      expect(reduced).toContain("::view-transition-group(*)");
      expect(reduced).toMatch(/animation-duration:\s*0s/);
      const pageEnter = /@utility page-enter \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";
      expect(pageEnter).toContain("@supports not (view-transition-name: none)");
      expect(pageEnter.indexOf("@media (prefers-reduced-motion: no-preference)")).toBeGreaterThan(
        pageEnter.indexOf("@supports not"),
      );
    });

    it("TC-192: max(cũ, mới) <= 250ms (120ms / 200ms)", () => {
      const source = css();
      const ms = (selector: string) =>
        Number(new RegExp(`${selector}\\)\\s*\\{[^}]*?(\\d+)ms`).exec(source)?.[1] ?? Number.NaN);
      const old = ms("::view-transition-old\\(\\.vt-page");
      const next = ms("::view-transition-new\\(\\.vt-page");
      expect(old).toBe(120);
      expect(next).toBe(200);
      expect(Math.max(old, next)).toBeLessThanOrEqual(250);
    });
  });

  it("thẻ cụm sân nhấc 4px và ảnh phóng 1.05 (ui-polish-2) chỉ khi không giảm chuyển động", () => {
    const card = read("features/browse/components/venue-card.tsx");
    expect(card).toContain("motion-safe:hover:-translate-y-1");
    expect(card).toContain("motion-safe:focus-within:-translate-y-1");
    expect(card).toContain("motion-safe:group-hover:scale-105");
    expect(card).toContain("motion-safe:group-focus-within:scale-105");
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

  // ux-power TC-129 (BR-18): đổi trạng thái lạc quan (huỷ, check-in, hoàn tác) không thêm hiệu ứng
  // nào ngoài `motion-safe:`; hiện tại không có hiệu ứng riêng nên mọi class chuyển động mới đều phải
  // có tiền tố này.
  it("huỷ / check-in lạc quan: mọi class chuyển động đều có motion-safe:", () => {
    const dir = path.join(srcDir, "features/booking-status");
    const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(path.join(dir, file), "utf8");
      expect(source, file).not.toMatch(/(?<!motion-safe:)(?:animate|transition)-/);
    }
    // Hộp huỷ / check-in và các toast hook cũng không tự thêm hiệu ứng
    for (const file of [
      "features/admin-bookings/use-cancelled-toast.ts",
      "features/my-bookings/use-cancelled-toast.ts",
      "features/staff-schedule/use-checked-in-toast.ts",
    ]) {
      expect(read(file), file).not.toMatch(/(?<!motion-safe:)(?:animate|transition)-/);
    }
  });
});
