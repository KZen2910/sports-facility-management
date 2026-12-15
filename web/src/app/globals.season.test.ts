import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";

const root = join(__dirname, "..", "..");
const css = readFileSync(join(__dirname, "globals.css"), "utf8");

const block =
  css.match(/\/\* season:noel:start \*\/([\s\S]*?)\/\* season:noel:end \*\//)?.[0] ?? "";

/** Bỏ khối lồng (@keyframes, @media) để còn lại các luật phẳng `selector{decls}`. */
function stripNested(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "@") {
      const open = text.indexOf("{", i);
      let depth = 0;
      let j = open;
      for (; j < text.length; j++) {
        if (text[j] === "{") depth++;
        if (text[j] === "}" && --depth === 0) break;
      }
      i = j + 1;
    } else out += text[i++];
  }
  return out;
}

type Rule = { selector: string; vars: Record<string, string> };
function rulesOf(text: string): Rule[] {
  return [...stripNested(text).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]
      .trim()
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim(),
    vars: Object.fromEntries(
      [...m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((v) => [v[1], v[2].trim()]),
    ),
  }));
}

/** Bỏ khoảng trắng thừa quanh ký hiệu để so khớp không phụ thuộc cách Prettier xuống dòng. */
const compact = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/ ?([{}:;,]) ?/g, "$1")
    .replace(/;}/g, "}")
    .trim();

const baseRules = rulesOf(css.replace(block, ""));
const rootVars = baseRules.find((r) => r.selector === ":root")!.vars;
const darkVars = baseRules.find((r) => r.selector === ".dark")!.vars;
const seasonRules = rulesOf(block).filter((r) => Object.keys(r.vars).length > 0);

type Scope = "toggle" | "site" | "site_fx";
function palette(scope: Scope, dark: boolean): Record<string, string> {
  const result = { ...rootVars, ...(dark ? darkVars : {}) };
  for (const rule of seasonRules) {
    if (rule.selector.includes("html.dark[") && !dark) continue;
    if (rule.selector.includes("site_fx") && scope !== "site_fx") continue;
    Object.assign(result, rule.vars);
  }
  return result;
}

describe("khối season:noel trong globals.css", () => {
  it("TC-432 ≤ 2048 byte, chỉ mã hex", () => {
    expect(block).not.toBe("");
    expect(Buffer.byteLength(block)).toBeLessThanOrEqual(2048);
    expect(block).not.toMatch(/oklch|hsl/i);
  });

  it("TC-431 không khai báo biến 'không đổi', chỉ ghi đè --turf / --background / --card ở site_fx", () => {
    const forbidden =
      /^--(primary|ring|sidebar|accent|secondary|muted|foreground|popover|border|input|destructive|chart|turf-strong|success-text|error-text|drop-target|chalk|flag)/;
    const overridden = new Set<string>();
    for (const rule of seasonRules)
      for (const name of Object.keys(rule.vars)) {
        expect(name, name).not.toMatch(forbidden);
        if (!name.startsWith("--season-")) overridden.add(name);
      }
    expect([...overridden].sort()).toEqual(["--background", "--card", "--turf"]);
    for (const rule of seasonRules)
      if (Object.keys(rule.vars).some((n) => !n.startsWith("--season-")))
        expect(rule.selector).toContain("site_fx");
  });

  it("TC-364 mọi luật nằm dưới html[data-season=noel]; ẩn pill mặc định; có reduced-motion", () => {
    for (const rule of seasonRules) expect(rule.selector).toContain("html");
    const flat = compact(stripNested(block));
    expect(flat).toContain('[data-season-part="noel"]{display:none}');
    expect(flat).toMatch(
      /html\[data-season="noel"\]:is\(\[data-season-scope="site"\],\[data-season-scope="site_fx"\]\) \[data-season-part="noel"\]\{display:inline\}/,
    );
    expect(compact(block)).toMatch(
      /@media \(prefers-reduced-motion:reduce\)\{html\[data-season\][^}]*animation:none/,
    );
  });

  it("TC-459 luật venue-grid nằm trong khối, chỉ ở scope site / site_fx", () => {
    expect(compact(block)).toMatch(
      /html\[data-season="noel"\]:is\(\[data-season-scope="site"\],\[data-season-scope="site_fx"\]\) \[data-season-slot="venue-grid"\]\{padding-top:24px;row-gap:32px\}/,
    );
  });

  it("TC-433 mức toggle / site giữ màu gốc; site_fx ghi đè màu đậm", () => {
    for (const dark of [false, true]) {
      const base = { ...rootVars, ...(dark ? darkVars : {}) };
      for (const scope of ["toggle", "site"] as const) {
        const p = palette(scope, dark);
        for (const name of ["--turf", "--background", "--card", "--primary"])
          expect(p[name]).toBe(base[name]);
      }
      expect(palette("site_fx", dark)["--turf"]).not.toBe(base["--turf"]);
    }
    expect(palette("site_fx", true)["--background"]).toBe("#08120d");
    expect(palette("site_fx", true)["--card"]).toBe("#0f1e16");
    expect(palette("site_fx", false)["--background"]).toBe("#ffffff");
  });

  it("TC-470 không có --season-title / --season-border / --season-sidebar-bg", () => {
    const scan = (dir: string): string[] =>
      !existsSync(dir)
        ? []
        : readdirSync(dir).flatMap((name) => {
            const p = join(dir, name);
            if (statSync(p).isDirectory()) return name === "node_modules" ? [] : scan(p);
            return /\.(css|ts|tsx)$/.test(name) &&
              !name.endsWith(".test.ts") &&
              !name.endsWith(".test.tsx")
              ? [p]
              : [];
          });
    const files = [...scan(join(root, "src")), ...scan(join(root, "public", "themes"))];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/--season-(title|border|sidebar-bg)/);
    }
  });
});

describe("TC-484 nhãn Cao điểm: --season-accent-soft-fg trên --season-accent-soft ≥ 4.5:1 (Sáng và Tối, mọi mức)", () => {
  it.each([
    ["site", false],
    ["site", true],
    ["site_fx", false],
    ["site_fx", true],
  ] as [Scope, boolean][])("scope %s, dark=%s", (scope, dark) => {
    const p = palette(scope, dark);
    expect(
      contrastRatio(p["--season-accent-soft-fg"], p["--season-accent-soft"]),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe("TC-430 tương phản AA của bảng màu hiệu lực", () => {
  const cases: [Scope, boolean][] = [
    ["site", false],
    ["site", true],
    ["site_fx", false],
    ["site_fx", true],
  ];
  const text: [string, string][] = [
    ["--foreground", "--background"],
    ["--foreground", "--card"],
    ["--card-foreground", "--card"],
    ["--muted-foreground", "--background"],
    ["--muted-foreground", "--card"],
    ["--primary", "--background"],
    ["--primary-foreground", "--primary"],
    ["--turf-strong", "--background"],
    ["--turf-strong", "--accent"],
    ["--season-accent", "--background"],
    ["--season-accent", "--card"],
    ["--chalk", "--turf"],
    ["--season-accent-soft-fg", "--season-accent-soft"],
    ["--foreground", "--season-accent-soft"],
  ];
  const ui: [string, string][] = [
    ["--season-accent", "--season-accent-soft"],
    ["--season-gold", "--background"],
    ["--ring", "--background"],
  ];
  it.each(cases)("scope %s, dark=%s", (scope, dark) => {
    const p = palette(scope, dark);
    for (const [fg, bg] of text)
      expect(contrastRatio(p[fg], p[bg]), `${fg} / ${bg}`).toBeGreaterThanOrEqual(4.5);
    for (const [fg, bg] of ui)
      expect(contrastRatio(p[fg], p[bg]), `${fg} / ${bg}`).toBeGreaterThanOrEqual(3);
  });
});

describe("ui-polish-2 nhãn bậc giá --tier-*: chữ trên nền ≥ 4.5:1 (Sáng và Tối, mọi mức)", () => {
  it.each([
    ["toggle", false],
    ["toggle", true],
    ["site", false],
    ["site", true],
    ["site_fx", false],
    ["site_fx", true],
  ] as [Scope, boolean][])("scope %s, dark=%s", (scope, dark) => {
    const p = palette(scope, dark);
    for (const tier of ["peak", "value"]) {
      expect(
        contrastRatio(p[`--tier-${tier}-fg`], p[`--tier-${tier}`]),
        tier,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
