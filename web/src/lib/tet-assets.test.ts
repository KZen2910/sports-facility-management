import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// public/themes/tet.css và public/themes/tet/*.vN.svg (tet-theme FE-7, design 4.3 và 4.5). Khung: mỗi PR sau chỉ
// thêm luật / hình mới, test này giữ tiền tố, danh sách slot cho phép và ngân sách dung lượng.

const root = join(__dirname, "..", "..");
const themesDir = join(root, "public", "themes");
const css = readFileSync(join(themesDir, "tet.css"), "utf8");
const PREFIX =
  'html[data-season="tet"]:is([data-season-scope="site"],[data-season-scope="site_fx"])';
const FX_PREFIX = 'html[data-season="tet"][data-season-scope="site_fx"]';
const gz = (text: string | Buffer): number => gzipSync(text).length;

// Danh sách cho phép (design 4.3): slot dùng lại từ Noel, deco / frame mới của Tết
const ALLOWED_SLOTS = new Set([
  "nav",
  "hero",
  "hero-strip",
  "venue-cover",
  "venue-hero-cover",
  "success-card",
  "ticket-body",
  "ticket-stamp",
  "qr-frame",
  "venues-empty",
  "empty-gift",
  "not-found",
  "loading",
]);
const ALLOWED_DECOS = new Set([
  "hero-tet",
  "hero-tet-goat-day",
  "hero-tet-goat-night",
  "hero-tet-mai",
  "hero-tet-lantern",
  "hero-tet-hill",
  "tet-goat-lixi",
  "tet-seal",
]);
const ALLOWED_FRAMES = new Set([
  "scan-head",
  "scan-camera",
  "scan-idle",
  "scan-success",
  "profile-cover",
  "profile-avatar",
  "profile-tabs",
]);
// Slot chỉ Noel mới có: xuất hiện trong tet.css là đỏ (AC-03.7)
const NOEL_ONLY_SLOTS = [
  "logo",
  "search",
  "filters",
  "price-table",
  "booking-steps",
  "cost",
  "contact",
  "sidebar",
  "page-head",
  "footer",
  "gift-grid",
  "venue-card",
  "venue-grid",
  "venue-hero-hat",
  "empty-otter-gift",
];

type Rule = { selector: string; body: string };
function rulesOf(text: string): Rule[] {
  const out: Rule[] = [];
  const walk = (src: string) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf("{", i);
      if (open < 0) break;
      const head = src
        .slice(i, open)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s+/g, " ")
        .replace(/\( /g, "(")
        .replace(/ \)/g, ")")
        .replace(/, \[/g, ",[")
        .trim();
      let depth = 0;
      let j = open;
      for (; j < src.length; j++) {
        if (src[j] === "{") depth++;
        if (src[j] === "}" && --depth === 0) break;
      }
      const body = src.slice(open + 1, j);
      if (head.startsWith("@media")) walk(body);
      else if (!head.startsWith("@keyframes")) out.push({ selector: head, body });
      i = j + 1;
    }
  };
  walk(text);
  return out;
}
const rules = rulesOf(css);

function splitTop(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of selector) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const svgDir = join(themesDir, "tet");
const svgFiles = existsSync(svgDir) ? readdirSync(svgDir).filter((f) => f.endsWith(".svg")) : [];

describe("tet.css", () => {
  it("TC-1543 có luật; mọi selector bắt đầu bằng tiền tố Tết; không biến màu; không dính Noel", () => {
    expect(rules.length).toBeGreaterThan(0);
    const normalized = PREFIX.replace(/:is\(.*\)/, ":is(§)");
    for (const rule of rules)
      for (const part of splitTop(
        rule.selector.replaceAll(
          ':is([data-season-scope="site"],[data-season-scope="site_fx"])',
          ":is(§)",
        ),
      ))
        expect(part.startsWith(normalized) || part.startsWith(FX_PREFIX), part).toBe(true);
    expect(css).not.toMatch(/--[\w-]+\s*:/);
    expect(css).not.toMatch(/data-season="noel"|\/themes\/noel|noel\//);
  });

  it("TC-1543 không padding / margin / gap trên phần tử thật; width / height / inset chỉ ở pseudo hoặc [data-season-deco]", () => {
    for (const rule of rules) {
      if (/::(before|after)/.test(rule.selector)) continue;
      expect(rule.body, rule.selector).not.toMatch(/\b(padding|margin|gap|row-gap)\s*:/);
      if (!rule.selector.includes("[data-season-deco="))
        expect(rule.body, rule.selector).not.toMatch(/\b(width|height|inset)\s*:/);
    }
  });

  it("TC-1543 chỉ dùng slot / deco / frame trong danh sách cho phép; không slot chỉ Noel mới có", () => {
    for (const [, slot] of css.matchAll(/data-season-slot="([^"]+)"/g)) {
      expect(NOEL_ONLY_SLOTS, slot).not.toContain(slot);
      expect(ALLOWED_SLOTS.has(slot), `slot ${slot}`).toBe(true);
    }
    for (const [, deco] of css.matchAll(/data-season-deco="([^"]+)"/g))
      expect(ALLOWED_DECOS.has(deco), `deco ${deco}`).toBe(true);
    for (const [, frame] of css.matchAll(/data-season-frame="([^"]+)"/g))
      expect(ALLOWED_FRAMES.has(frame), `frame ${frame}`).toBe(true);
    for (const [, part] of css.matchAll(/data-season-part="([^"]+)"/g))
      expect(part, part).toMatch(/^tet(-dinh-mui)?$/);
  });

  it("TC-1543 không có hiệu ứng nhấp nháy / dây đèn; url() trỏ tới file có thật dưới tet/", () => {
    expect(css).not.toMatch(/blink|bulb|string-lights|snowfall/i);
    for (const [, file] of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      expect(file, file).toMatch(/^tet\/[\w-]+\.v\d+\.svg$/);
      expect(svgFiles, file).toContain(file.replace("tet/", ""));
    }
  });

  it("TC-1544 tet.css ≤ 7 KB gzip (ngân sách TQ-4)", () => {
    expect(gz(css)).toBeLessThanOrEqual(7 * 1024);
  });
});

describe("hình tet/*.vN.svg", () => {
  it("TC-1544 tên đúng dạng, mỗi hình ≤ 8 KB gzip (mục tiêu 4 KB, dê lớn 6 KB), mảng phẳng không filter / raster", () => {
    for (const file of svgFiles) {
      expect(file, file).toMatch(/^[a-z0-9-]+\.v\d+\.svg$/);
      const text = readFileSync(join(svgDir, file), "utf8");
      expect(gz(text), file).toBeLessThanOrEqual(8 * 1024);
      expect(text, file).not.toMatch(/<filter|feTurbulence|<image|<text|data:image/i);
    }
  });

  it("TC-1544 tổng hình Tết ≤ 40 KB gzip", () => {
    const total = svgFiles.reduce((sum, f) => sum + gz(readFileSync(join(svgDir, f))), 0);
    expect(total).toBeLessThanOrEqual(40 * 1024);
  });
});
