import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..");
const themesDir = join(root, "public", "themes");
const css = readFileSync(join(themesDir, "noel.css"), "utf8");
const PREFIX =
  'html[data-season="noel"]:is([data-season-scope="site"],[data-season-scope="site_fx"])';

type Rule = { selector: string; body: string };
/** Luật phẳng, kể cả luật nằm trong @media (giữ cờ `inMedia`). */
function rulesOf(text: string): (Rule & { inMedia: boolean })[] {
  const out: (Rule & { inMedia: boolean })[] = [];
  const walk = (src: string, inMedia: boolean) => {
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
        .replace(/"site"\], \[data-season-scope/g, '"site"],[data-season-scope')
        .trim();
      let depth = 0;
      let j = open;
      for (; j < src.length; j++) {
        if (src[j] === "{") depth++;
        if (src[j] === "}" && --depth === 0) break;
      }
      const body = src.slice(open + 1, j);
      if (head.startsWith("@media")) walk(body, true);
      else if (!head.startsWith("@keyframes")) out.push({ selector: head, body, inMedia });
      i = j + 1;
    }
  };
  walk(text, false);
  return out;
}
const rules = rulesOf(css);

describe("noel.css", () => {
  it("TC-434 mọi selector bắt đầu bằng tiền tố mùa; không biến màu", () => {
    expect(rules.length).toBeGreaterThan(10);
    for (const rule of rules)
      for (const part of rule.selector
        .replaceAll(':is([data-season-scope="site"],[data-season-scope="site_fx"])', ":is(§)")
        .split(",")
        .map((p) => p.trim()))
        expect(part.startsWith(PREFIX.replace(/:is\(.*\)/, ":is(§)")), part).toBe(true);
    expect(css).not.toMatch(/--[\w-]+\s*:/);
  });

  it("TC-434 không padding / margin / gap / width / height trên phần tử thật", () => {
    for (const rule of rules) {
      if (/::(before|after)/.test(rule.selector)) continue;
      expect(rule.body, rule.selector).not.toMatch(
        /\b(padding|margin|gap|row-gap|width|height)\s*:/,
      );
    }
  });

  it("TC-375 không có luật tuyết rơi", () => {
    expect(css).not.toMatch(/snowfall|snowflake|season-snow/i);
  });

  it("TC-458 mũ thẻ cụm sân ở lớp bọc ngoài, thông số đúng; mũ ảnh bìa nằm trong ảnh", () => {
    const hat = rules.find((r) => r.selector.endsWith('[data-season-slot="venue-card"]::before'))!;
    expect(hat.body).toContain("pointer-events: none");
    const top = Number(/top:\s*(-?\d+)px/.exec(hat.body)![1]);
    const left = Number(/left:\s*(-?\d+)px/.exec(hat.body)![1]);
    const width = Number(/width:\s*(\d+)px/.exec(hat.body)![1]);
    const rotate = Number(/rotate\((-?\d+)deg\)/.exec(hat.body)![1]);
    expect(-top).toBeLessThanOrEqual(16);
    expect(-left).toBeLessThanOrEqual(6);
    expect(width).toBeGreaterThanOrEqual(28);
    expect(width).toBeLessThanOrEqual(32);
    expect(rotate).toBeLessThanOrEqual(-15);
    expect(rotate).toBeGreaterThanOrEqual(-20);
    const cover = rules.find((r) =>
      r.selector.endsWith('[data-season-slot="venue-hero-cover"]::before'),
    )!;
    expect(Number(/top:\s*(-?\d+)px/.exec(cover.body)![1])).toBeGreaterThanOrEqual(0);
    expect(Number(/left:\s*(-?\d+)px/.exec(cover.body)![1])).toBeGreaterThanOrEqual(0);
  });

  it("TC-464 tuyết đọng: radial-gradient, không ảnh, không animation, chỉ tối + khu khách, không trong reduced-motion", () => {
    const snow = rules.filter((r) =>
      r.selector.includes('[data-season-slot="venue-cover"]::after'),
    );
    expect(snow.length).toBe(1);
    const [rule] = snow;
    expect(rule.selector).toContain('.dark[data-season-area="public"]');
    expect(rule.body).toContain("radial-gradient");
    expect(rule.body).not.toMatch(/animation|url\(/);
    expect(rule.inMedia).toBe(false);
  });

  it("mục đang chọn thanh bên: nền --season-accent-soft + vạch trái, không đổi kích thước", () => {
    const rule = rules.find((r) =>
      r.selector.endsWith('[data-season-slot="sidebar"] [aria-current="page"]'),
    )!;
    expect(rule.body).toContain("var(--season-accent-soft)");
    expect(rule.body).toMatch(/box-shadow:\s*inset 3px 0 0 var\(--season-accent\)/);
  });
});

describe("ảnh trang trí Noel", () => {
  const dir = join(themesDir, "noel");
  const files = readdirSync(dir);

  // Sửa nội dung một SVG thì PHẢI tăng hậu tố vN (đổi tên file + url() trong noel.css): /themes/* cache 1 năm, immutable (T-4).
  it("TC-474 mọi url() trỏ tới file có thật, tên *.vN.svg, vài KB", () => {
    const urls = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toMatch(/^noel\/[a-z-]+\.v\d+\.svg$/);
      expect(existsSync(join(themesDir, url)), url).toBe(true);
    }
    for (const file of files) {
      expect(file).toMatch(/\.v\d+\.svg$/);
      expect(statSync(join(dir, file)).size).toBeLessThan(10 * 1024);
    }
  });

  it("TC-474 chỉ noel.css tham chiếu /themes/noel/ (không file nào trong src/)", () => {
    const scan = (d: string): string[] =>
      readdirSync(d).flatMap((name) => {
        const p = join(d, name);
        if (statSync(p).isDirectory()) return scan(p);
        return /\.(ts|tsx|css)$/.test(name) && !name.endsWith(".test.ts") ? [p] : [];
      });
    for (const file of scan(join(root, "src")))
      expect(readFileSync(file, "utf8"), file).not.toMatch(/themes\/noel\//);
  });
});
