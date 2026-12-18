import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";

// Khối `season:tet` trong globals.css (tet-theme FE-5, design 4.4): kích thước, màu, không biến cấm, tương phản AA.

const css = readFileSync(join(__dirname, "globals.css"), "utf8");
const block = css.match(/\/\* season:tet:start \*\/([\s\S]*?)\/\* season:tet:end \*\//)?.[0] ?? "";
const compact = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/ ?([{}:;,]) ?/g, "$1")
    .replace(/;}/g, "}")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")")
    .trim();

const rules = [...block.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
  (m) => ({
    selector: m[1].trim().replace(/\s+/g, " "),
    vars: Object.fromEntries(
      [...m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((v) => [v[1], v[2].trim()]),
    ),
  }),
);
const rootVars = Object.fromEntries(
  [...css.matchAll(/:root\s*\{([^}]*)\}/g)].flatMap((m) =>
    [...m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((v) => [v[1], v[2].trim()]),
  ),
);
const darkVars = Object.fromEntries(
  [...css.matchAll(/(?:^|\n)\.dark\s*\{([^}]*)\}/g)].flatMap((m) =>
    [...m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((v) => [v[1], v[2].trim()]),
  ),
);
const palette = (dark: boolean): Record<string, string> => {
  const result: Record<string, string> = { ...rootVars, ...(dark ? darkVars : {}) };
  for (const rule of rules) {
    if (rule.selector.includes("html.dark[") && !dark) continue;
    Object.assign(result, rule.vars);
  }
  return result;
};

describe("khối season:tet trong globals.css", () => {
  it("TC-1541 có khối, ≤ 2048 byte, chỉ mã hex", () => {
    expect(block).not.toBe("");
    expect(Buffer.byteLength(block)).toBeLessThanOrEqual(2048);
    expect(block).not.toMatch(/oklch|hsl|rgb/i);
  });

  it("TC-1541 chỉ khai báo biến --season-*, không đụng --primary / --background / --card / --turf / trạng thái", () => {
    const names = rules.flatMap((r) => Object.keys(r.vars));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name, name).toMatch(/^--season-/);
    expect(block).not.toMatch(/--(primary|background|card|turf|destructive|success|error)/);
  });

  it("TC-1541 mọi luật nằm dưới html[data-season=tet] hoặc [data-season-part^=tet] / pill ngoài mùa", () => {
    for (const rule of rules)
      for (const part of rule.selector.split(/,(?![^(]*\))/).map((p) => p.trim()))
        expect(
          part.startsWith('html[data-season="tet"]') ||
            part.startsWith('html.dark[data-season="tet"]') ||
            part.startsWith('[data-season-part="tet'),
          part,
        ).toBe(true);
  });

  it("TC-1541 pill tet / tet-dinh-mui ẩn mặc định; con giáp chỉ hiện khi có data-season-zodiac; tắt part=off", () => {
    const flat = compact(block);
    expect(flat).toContain(
      '[data-season-part="tet"],[data-season-part="tet-dinh-mui"]{display:none}',
    );
    expect(flat).toMatch(
      /html\[data-season="tet"\]:is\(\[data-season-scope="site"\],\[data-season-scope="site_fx"\]\) \[data-season-part="tet"\]\{display:inline\}/,
    );
    expect(flat).toMatch(
      /html\[data-season="tet"\]\[data-season-zodiac="dinh-mui"\]:is\(\[data-season-scope="site"\],\[data-season-scope="site_fx"\]\) \[data-season-part="tet-dinh-mui"\]\{display:inline\}/,
    );
    expect(flat).toMatch(/\[data-season-part="off"\]\{display:none\}/);
  });

  it("TC-1541 giữ --primary: không biến nào của Tết đè lên bảng màu gốc", () => {
    for (const dark of [false, true]) {
      const base = { ...rootVars, ...(dark ? darkVars : {}) };
      const p = palette(dark);
      for (const name of ["--primary", "--background", "--card", "--turf", "--ring"])
        expect(p[name]).toBe(base[name]);
    }
    expect(rootVars["--primary"]).toBeDefined();
  });
});

describe("TC-1542 tương phản AA của màu Tết (Sáng và Tối)", () => {
  it.each([false, true])("dark=%s", (dark) => {
    const p = palette(dark);
    const text: [string, string][] = [
      ["--season-accent", "--background"],
      ["--season-accent", "--card"],
      ["--season-accent-2", "--background"],
      ["--season-accent-2", "--card"],
      ["--season-accent-soft-fg", "--season-accent-soft"],
      ["--foreground", "--season-accent-soft"],
    ];
    for (const [fg, bg] of text)
      expect(contrastRatio(p[fg], p[bg]), `${fg} / ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p["--season-gold"], p["--background"])).toBeGreaterThanOrEqual(3);
  });

  it("Vàng mai gốc không dùng làm chữ ở Sáng (1,82:1) nên --season-accent Sáng là Vàng mai đậm", () => {
    expect(contrastRatio("#F2B705", "#ffffff")).toBeLessThan(3);
    expect(palette(false)["--season-accent"]).toBe("#8a6500");
    expect(palette(true)["--season-accent"]).toBe("#f2b705");
  });
});
