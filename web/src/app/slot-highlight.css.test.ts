import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// realtime-slots TC-L08 (AC-01.6): nền nhấn ô vừa đổi chỉ chạy khi không giảm chuyển động và không
// đổi kích thước (CLS = 0). Vitest không áp CSS nên đọc thẳng globals.css, như motion.test.ts.

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "globals.css"),
  "utf8",
);
const keyframes = /@keyframes slot-changed\s*\{([\s\S]*?\n\})\s*\n/.exec(css)?.[1] ?? "";
const rule =
  /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\[data-slot-changed="true"\][^}]*\}/.exec(
    css,
  )?.[0];

describe("realtime-slots slot-changed CSS", () => {
  it("TC-L08: hiệu ứng chỉ nằm trong @media (prefers-reduced-motion: no-preference)", () => {
    expect(rule).toBeDefined();
    expect(rule).toContain("animation: slot-changed 2s");
    // Không có chỗ nào khác áp animation lên ô này
    expect(css.split('[data-slot-changed="true"]')).toHaveLength(2);
  });

  it("TC-L08: keyframes không đổi width, height, padding, margin, border-width", () => {
    expect(keyframes).not.toBe("");
    for (const property of ["width", "height", "padding", "margin", "border", "top", "left"]) {
      expect(keyframes, property).not.toMatch(new RegExp(`(^|[\s;{])${property}[a-z-]*\s*:`));
    }
    expect(keyframes).toContain("outline");
  });
});
