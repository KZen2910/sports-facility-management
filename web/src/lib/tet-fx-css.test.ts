import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "../../public/themes/tet.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Nội dung các khối `@media (prefers-reduced-motion: no-preference) { ... }` (cân ngoặc). */
function noPreferenceBlocks(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf("@media (prefers-reduced-motion: no-preference)", from);
    if (at < 0) break;
    let depth = 0;
    let i = text.indexOf("{", at);
    const start = i;
    for (; i < text.length; i += 1) {
      if (text[i] === "{") depth += 1;
      if (text[i] === "}" && --depth === 0) break;
    }
    out.push(text.slice(start, i + 1));
    from = i + 1;
  }
  return out;
}

describe("N9 vòng lặp CSS và cánh hoa (TC-1565, 1586, 1587)", () => {
  const blocks = noPreferenceBlocks(css);
  const guarded = blocks.join("\n");
  const outside = blocks.reduce((rest, block) => rest.replace(block, ""), css);

  it("mọi `animation:` nằm trong khối không-giảm-chuyển-động và dưới tiền tố site_fx", () => {
    expect(outside).not.toMatch(/animation\s*:/);
    for (const rule of guarded.matchAll(/([^{}]+)\{[^{}]*animation\s*:/g)) {
      expect(rule[1], rule[1]).toMatch(/\[data-season-scope="site_fx"\]/);
    }
  });
  it("đèn, dây, lân lắc đúng 3 lần rồi đứng yên", () => {
    expect(guarded).toMatch(/\.lac\s*\{[^}]*animation:\s*tet-lac 2\.4s ease-in-out 3;/);
    expect(guarded).toMatch(/cau-chu\s*\{[^}]*tet-nhun 0\.75s ease-in-out 3;/);
  });
  it("cánh mai Sáng một đợt ≤ 5 s rồi mờ hẳn; cánh đào Tối lặp", () => {
    const sang = guarded.match(/\[data-mode="sang"\]\s*\.roi\s*\{[^}]*\}/)?.[0] ?? "";
    const dur = parseFloat(sang.match(/tet-roi-mot-dot ([\d.]+)s/)?.[1] ?? "99");
    const delay = parseFloat(sang.match(/\* ([\d.]+)s\)/)?.[1] ?? "99");
    // Chỉ số --i lớn nhất lấy từ chính các cảnh Sáng (B-5: trước đây giả định 3 trong khi thật là 21 → 8,2 s)
    const dir = resolve(__dirname, "../../public/themes/tet");
    let maxIndex = 0;
    for (const file of ["hero-sang-rong-dong.v1.svg", "hero-sang-hep-dong.v1.svg"]) {
      const svg = readFileSync(resolve(dir, file), "utf8");
      for (const m of svg.matchAll(/class="roi"[^>]*style="--i:(\d+)"/g))
        maxIndex = Math.max(maxIndex, Number(m[1]));
    }
    expect(maxIndex).toBeGreaterThan(3);
    expect(dur + maxIndex * delay).toBeLessThanOrEqual(5);
    expect(sang).toMatch(/both/);
    expect(guarded).toMatch(/\[data-mode="toi"\]\s*\.roi\s*\{[^}]*infinite/);
  });
  it("chu kỳ quầng lửa ≥ 2 s; tạm dừng khi ngoài khung nhìn", () => {
    expect(guarded).toMatch(/\.quang\s*\{[^}]*tet-quang 2\.4s/);
    expect(guarded).toMatch(/\[data-paused\] \*\s*\{\s*animation-play-state:\s*paused/);
  });
});
