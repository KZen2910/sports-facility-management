import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { PROFILE_COVER_PAIR, TET_COUPLETS } from "./tet-couplets";

// tet-theme PR3 (khu riêng tư): TC-1600, 1602, 1605, 1612, 1613, 1614, 1618. Khối CSS PR3 nằm cuối tet.css.

const themes = join(__dirname, "..", "..", "public", "themes");
const css = readFileSync(join(themes, "tet.css"), "utf8");
const block = css.slice(css.indexOf("==== PR3"));
const svgs = readdirSync(join(themes, "tet"));

describe("TC-1602 dải tiêu đề /staff/scan đạt AA (h1 trên giấy điệp)", () => {
  it.each([
    ["h1 Sáng", "#10231a", "#fdf6e1", 15],
    ["mô tả Sáng (muted-foreground)", "#56655c", "#fdf6e1", 4.5],
    ["h1 Tối", "#e8efe9", "#401f19", 12.5],
    ["mô tả Tối (muted-foreground)", "#a3b5aa", "#401f19", 4.5],
  ])("%s", (_n, fg, bg, min) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
    expect(block).toContain(bg);
  });
});

describe("khối CSS PR3", () => {
  it("TC-1600 chỉ dùng móc frame đã cho phép, không slot Noel, không đụng nội dung tab", () => {
    const frames = [...block.matchAll(/data-season-frame="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(frames)).toEqual(
      new Set([
        "scan-head",
        "scan-camera",
        "scan-idle",
        "scan-success",
        "profile-cover",
        "profile-avatar",
        "profile-tabs",
      ]),
    );
    expect(block).not.toMatch(/data-season-slot/);
    expect(block).not.toMatch(/\b(input|textarea|form|button)\b[^{]*\{/);
  });

  it("TC-1605 mọi chuyển động nằm trong prefers-reduced-motion: no-preference và chỉ ở site_fx", () => {
    const outside = block.replace(
      /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*\n\}\n/,
      "",
    );
    expect(outside).not.toMatch(/animation|@keyframes/);
    expect(block).toMatch(/\[data-season-scope="site_fx"\]\s*\[data-season-frame="scan-success"\]/);
  });

  it("TC-1604 cánh mai bung một lần, trễ + thời lượng ≤ 1,0 s", () => {
    const m = /animation:\s*tet-bloom\s+([\d.]+)s\s+[^;]*?\s([\d.]+)s\s+both;/.exec(block);
    expect(m).not.toBeNull();
    expect(Number(m![1]) + Number(m![2])).toBeLessThanOrEqual(1);
    expect(block).not.toMatch(/infinite/);
  });

  it("TC-1603 dê chờ ≤ 64 px và chỉ khi data-scan-phase=scan", () => {
    const rule =
      /\[data-scan-phase="scan"\]\s*\[data-season-frame="scan-idle"\]\s*\{([^}]*)\}/.exec(block);
    expect(rule).not.toBeNull();
    expect(Number(/width:\s*(\d+)px/.exec(rule![1])![1])).toBeLessThanOrEqual(64);
    expect(Number(/height:\s*(\d+)px/.exec(rule![1])![1])).toBeLessThanOrEqual(64);
  });

  it("TC-1613 điểm nhấn tab là pseudo tuyệt đối trên [aria-current], không đổi màu chữ / viền", () => {
    const rule = /\[aria-current="page"\]::after\s*\{([^}]*)\}/.exec(block);
    expect(rule![1]).toContain("position: absolute");
    expect(block).not.toMatch(/\[aria-current="page"\]\s*\{[^}]*(color|border|outline)/);
  });

  it("TC-1618 hình PR3 có thật, ≤ 8 KB gzip và tổng hình /staff/scan ≤ 25 KB", () => {
    const files = [...block.matchAll(/url\("tet\/([\w-]+\.v\d+\.svg)"\)/g)].map((m) => m[1]);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(svgs, f).toContain(f);
    const gz = (f: string) => gzipSync(readFileSync(join(themes, "tet", f))).length;
    for (const f of new Set(files)) expect(gz(f), f).toBeLessThanOrEqual(8 * 1024);
    const scan = [
      "dai-xuan-dinh-mui",
      "dai-mung-xuan",
      "goc-camera-tl",
      "goc-camera-tr",
      "goc-camera-bl",
      "goc-camera-br",
      "de-nho-64",
      "vien-mai",
    ].map((n) => svgs.find((f) => f.startsWith(`${n}.v`)) ?? "");
    // Chỉ một trong hai nhãn được tải cùng lúc
    const total = scan.filter((f) => !f.startsWith("dai-mung")).reduce((t, f) => t + gz(f), 0);
    expect(total).toBeLessThanOrEqual(25 * 1024);
  });
});

describe("Q21 cặp câu đối ảnh bìa hồ sơ", () => {
  it("trái Vạn sự như ý, phải An khang thịnh vượng", () => {
    const text = (id: string) => TET_COUPLETS.find((c) => c.id === id)?.text;
    expect(text(PROFILE_COVER_PAIR.left)).toBe("Vạn sự như ý");
    expect(text(PROFILE_COVER_PAIR.right)).toBe("An khang thịnh vượng");
  });
});
