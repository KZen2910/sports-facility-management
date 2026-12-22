import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import forbidden from "../components/theme/tet/svg-forbidden.json";
import { contrastRatio } from "./contrast";

// tet-nang-cao PR B (A, B, E, J, K, L): khối cuối của public/themes/tet-plus.css, hình dưới public/themes/tet,
// và các móc ở TSX (design 4.6, test case TC-1710..TC-1732, TC-1742). Chỉ đọc khối của PR B nên không đụng khối PR A.

const root = join(__dirname, "..", "..");
const themes = join(root, "public", "themes");
const MARK = "/* ==== PR B (tet-nang-cao): A, B, E, J, K, L ==== */";
const whole = readFileSync(join(themes, "tet-plus.css"), "utf8");
const css = whole.slice(whole.indexOf(MARK));
const src = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");
const gz = (text: string | Buffer) => gzipSync(text, { level: 9 }).length;

const PREFIX =
  'html[data-season="tet"]:is([data-season-scope="site"],[data-season-scope="site_fx"])';
const FX_PREFIX = 'html[data-season="tet"][data-season-scope="site_fx"]';

type Rule = { selector: string; body: string; media: string[] };
function rulesOf(text: string): Rule[] {
  const out: Rule[] = [];
  const walk = (chunk: string, media: string[]) => {
    let i = 0;
    while (i < chunk.length) {
      const open = chunk.indexOf("{", i);
      if (open < 0) break;
      const head = chunk
        .slice(i, open)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s+/g, " ")
        .replace(/\( /g, "(")
        .replace(/ \)/g, ")")
        .replace(/, \[/g, ",[")
        .replace(/, :is/g, ",:is")
        .trim();
      let depth = 0;
      let j = open;
      for (; j < chunk.length; j++) {
        if (chunk[j] === "{") depth++;
        if (chunk[j] === "}" && --depth === 0) break;
      }
      const body = chunk.slice(open + 1, j);
      if (head.startsWith("@media")) walk(body, [...media, head]);
      else if (!head.startsWith("@keyframes")) out.push({ selector: head, body, media });
      i = j + 1;
    }
  };
  walk(text, []);
  return out;
}
const rules = rulesOf(css);
const norm = (selector: string) =>
  selector.replaceAll(':is([data-season-scope="site"],[data-season-scope="site_fx"])', ":is(§)");

describe("tet-plus.css khối PR B", () => {
  it("có luật; mọi selector bắt đầu bằng tiền tố Tết; không biến màu; không dính Noel", () => {
    expect(rules.length).toBeGreaterThan(10);
    const prefix = norm(PREFIX);
    for (const rule of rules)
      expect(
        norm(rule.selector).startsWith(prefix) || rule.selector.startsWith(FX_PREFIX),
        rule.selector,
      ).toBe(true);
    expect(css).not.toMatch(/--[\w-]+\s*:/);
    expect(css).not.toMatch(/data-season="noel"|noel\//);
  });

  it("không position trên phần tử thật (chỉ pseudo-element hoặc [data-season-deco]); hộp tham chiếu do TSX đặt relative", () => {
    for (const rule of rules) {
      if (/::(before|after)/.test(rule.selector) || rule.selector.includes("[data-season-deco]"))
        continue;
      expect(rule.body, rule.selector).not.toMatch(/\bposition\s*:/);
    }
  });

  it("không padding / margin / gap trên phần tử thật; width / height / inset chỉ ở pseudo", () => {
    for (const rule of rules) {
      if (/::(before|after)/.test(rule.selector)) continue;
      expect(rule.body, rule.selector).not.toMatch(
        /\b(padding|margin)(-[a-z-]+)?\s*:|\b(row-|column-)?gap\s*:|\b(width|height|inset)\s*:/,
      );
    }
  });

  it("chỉ dùng slot logo / nav / footer / sidebar và frame head-*; không slot chỉ Noel", () => {
    const slots = new Set([...css.matchAll(/data-season-slot="([^"]+)"/g)].map((m) => m[1]));
    expect([...slots].sort()).toEqual(["footer", "logo", "nav", "sidebar"]);
    const frames = new Set([...css.matchAll(/data-season-frame="([^"]+)"/g)].map((m) => m[1]));
    expect([...frames].sort()).toEqual([
      "head-admin",
      "head-bookings",
      "head-inbox",
      "head-staff",
      "head-tasks",
    ]);
    expect(css).not.toContain('"page-head"');
    // /staff/scan, /account*: không frame nào khác ngoài head-* được nhắc
    expect(css).not.toMatch(/scan-head|profile-/);
  });

  it("TC-1665 mọi animation / transition nằm trong no-preference + site_fx; hữu hạn, ≤ 5 s, mỗi chu kỳ ≥ 1 s", () => {
    expect(css).not.toMatch(/infinite|blink|string-lights|snowfall/i);
    const moving = rules.filter((r) => /\b(animation|transition)\s*:/.test(r.body));
    expect(moving.length).toBeGreaterThan(0);
    for (const rule of moving) {
      expect(rule.media, rule.selector).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(rule.selector.startsWith(FX_PREFIX), rule.selector).toBe(true);
      const m = /animation:\s*([\w-]+)\s+([\d.]+)s\s+[\w-]+\s+(\d+)\s*;/.exec(rule.body);
      expect(m, rule.selector).not.toBeNull();
      const [, , duration, count] = m!;
      expect(Number(duration)).toBeGreaterThanOrEqual(1);
      expect(Number(duration) * Number(count)).toBeLessThanOrEqual(5);
    }
  });

  it("TC-1720 dây đèn chỉ đung đưa ở khu khách; admin / staff tĩnh", () => {
    const sway = rules.filter((r) => /animation:/.test(r.body));
    expect(sway).toHaveLength(1);
    expect(sway[0].selector).toContain('[data-season-area="public"]');
    expect(sway[0].selector).toContain('[data-season-slot="nav"]::before');
    expect(sway[0].body).toContain("tet-dua 1s ease-in-out 3");
    expect(css).toContain("@keyframes tet-dua");
    // dây lắc thấy được (preview: translateX ±3px + skewX ∓2.5deg) và không gây cuộn ngang (left / right 3px)
    expect(css).toMatch(/translateX\(3px\) skewX\(-2\.5deg\)/);
    expect(css).toMatch(/translateX\(-3px\) skewX\(2\.5deg\)/);
    const string = rules.find(
      (r) => r.selector.endsWith('[data-season-slot="nav"]::before') && /day-den/.test(r.body),
    )!;
    expect(string.body).toMatch(/left:\s*3px/);
    expect(string.body).toMatch(/right:\s*3px/);
    expect(string.body).toMatch(/top:\s*calc\(100% \+ 1px\)/);
    expect(css).not.toMatch(/gsap/i);
  });

  it("hình ≥ 1024 px (dau-*) chỉ khai báo trong @media (min-width: 1024px); mọi url() trỏ file có thật", () => {
    for (const rule of rules) {
      for (const [, file] of rule.body.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
        expect(file, file).toMatch(/^tet\/[\w-]+\.v\d+\.svg$/);
        expect(existsSync(join(themes, file)), file).toBe(true);
        if (/dau-/.test(file)) expect(rule.media, file).toContain("@media (min-width: 1024px)");
      }
    }
  });

  it("E: dải ≤ 8 px, cành mai chồi ≤ 36 px, thu nhỏ < 640 px (chồi ≤ 20 px), ẩn < 360 px", () => {
    const strip = rules.find((r) => r.selector.endsWith('[data-season-slot="footer"]::before'));
    expect(/border-top:\s*(\d+)px/.exec(strip!.body)?.[1]).toBe("6");
    const branch = rules.filter((r) => r.selector.endsWith('[data-season-slot="footer"]::after'));
    const px = (body: string, prop: string) =>
      Number(new RegExp(`${prop}:\\s*(-?\\d+)px`).exec(body)?.[1]);
    const big = branch.find((r) => r.media.length === 0)!;
    expect(-px(big.body, "top")).toBeLessThanOrEqual(36);
    expect(px(big.body, "width")).toBe(112);
    const small = branch.find((r) => r.media.includes("@media (max-width: 639px)"))!;
    expect(-px(small.body, "top")).toBeLessThanOrEqual(20);
    expect(px(small.body, "width")).toBe(72);
    const hidden = branch.find((r) => r.media.includes("@media (max-width: 359px)"))!;
    expect(hidden.body).toMatch(/display:\s*none/);
  });

  it("J: chỉ đổi nền + vạch trái trên mục aria-current; thu gọn ẩn bông mai", () => {
    const item = rules.find(
      (r) => r.selector.endsWith('[aria-current="page"]') && /background-color/.test(r.body),
    )!;
    expect(item.body).toContain("var(--season-accent-soft)");
    expect(item.body).toMatch(/box-shadow:\s*inset 3px 0 0 var\(--season-accent\)/);
    expect(item.body).not.toMatch(/(^|[\s;])color\s*:/);
    const collapsed = rules.find((r) => r.selector.includes("[data-collapsed]"))!;
    expect(collapsed.selector).toMatch(/\[aria-current="page"\]::after$/);
    expect(collapsed.body).toMatch(/display:\s*none/);
  });

  it("TC-1669 chữ text-primary trên --season-accent-soft của khối season:tet đạt AA ở Sáng và Tối", () => {
    const g = src("app/globals.css");
    const tet = (block: RegExp) => block.exec(g)!;
    const light = tet(/html\[data-season="tet"\]\s*\{([^}]*)\}/);
    const dark = tet(/html\.dark\[data-season="tet"\]\s*\{([^}]*)\}/);
    const soft = (m: RegExpExecArray) => /--season-accent-soft:\s*(#[0-9a-f]{6})/i.exec(m[1])![1];
    const primary = (re: RegExp) => re.exec(g)![1];
    expect(
      contrastRatio(primary(/:root\s*\{[\s\S]*?--primary:\s*(#[0-9a-f]{6})/i), soft(light)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(primary(/\.dark\s*\{[\s\S]*?--primary:\s*(#[0-9a-f]{6})/i), soft(dark)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("TC-1670 màu chỉ trong bảng Tết (BR-06)", () => {
    const allowed = new Set(["#c8102e", "#8e0e1c", "#f5c518", "#c8962e", "#1a1210", "#fff8ec"]);
    for (const [hex] of css.matchAll(/#[0-9a-fA-F]{3,6}\b/g))
      expect(allowed.has(hex.toLowerCase()), hex).toBe(true);
  });

  it("ngân sách: khối PR B ≤ 2,5 KB gzip (trần cả tet-plus.css 6 KB, tổng 13 KB)", () => {
    expect(gz(css)).toBeLessThanOrEqual(2.5 * 1024);
    expect(gz(whole)).toBeLessThanOrEqual(6 * 1024);
    expect(gz(whole) + gz(readFileSync(join(themes, "tet.css")))).toBeLessThanOrEqual(13 * 1024);
  });
});

describe("hình PR B", () => {
  const CAP: Record<string, number> = {
    "day-den": 2048,
    "vien-othoi": 1024,
    "canh-mai-chan": 4096,
    "dau-admin": 4096,
    "dau-staff": 4096,
    "dau-tasks": 4096,
    "dau-inbox": 4096,
    "dau-don": 4096,
  };
  it("TC-1667 đủ file, đúng trần ở bảng 4.7, không title / aria-label / phần tử cấm, id có tiền tố tên file", () => {
    for (const [name, cap] of Object.entries(CAP)) {
      const file = join(themes, "tet", `${name}.v1.svg`);
      const text = readFileSync(file, "utf8");
      expect(gz(text), name).toBeLessThanOrEqual(cap);
      // danh sách phần tử cấm dùng chung với inline-svg.ts / tet-assets.mjs, cộng các kiểm riêng của PR B
      const banned = new RegExp(`<(?:${forbidden.elements.join("|")})[\\s/>]`, "i");
      expect(text, name).not.toMatch(banned);
      expect(text, name).not.toMatch(/<title|aria-label|\son[a-z]+\s*=|href="(?!#)|url\((?!#)/i);
      for (const [, id] of text.matchAll(/\sid="([^"]+)"/g))
        expect(id.startsWith(`${name}-`), id).toBe(true);
      // khớp nguồn của designer (không sửa tay)
      const source = readFileSync(
        join(root, "..", "docs", "features", "tet-nang-cao", "preview", "assets", `${name}.svg`),
        "utf8",
      );
      expect(text.replace(new RegExp(`${name}-`, "g"), "").trim()).toBe(source.trim());
    }
  });
});

describe("ngân sách trang nặng nhất (TC-1594, design 6)", () => {
  const sizeOf = (name: string) => {
    const dir = join(themes, "tet");
    const file = readdirSync(dir)
      .filter((f) => f.startsWith(`${name}.v`))
      .sort()
      .pop();
    expect(file, name).toBeDefined();
    return gz(readFileSync(join(dir, file!)));
  };
  const sum = (names: string[]) => names.reduce((total, n) => total + sizeOf(n), 0);
  const PR_B = ["day-den", "canh-mai-chan", "bong-mai", "vien-othoi"];
  const withoutDup = (names: string[]) => [...new Set(names)];

  it("/booking/new ở SITE_FX: hình PR A + bông mai, dây đèn, cành mai chân trang, dải ô thoi ≤ 80 KB", () => {
    const pageA = [
      "bong-mai",
      "nap-bao",
      "vien-othoi",
      "vien-may",
      "den-buoc",
      "den-buoc-tat",
      "chi-phi",
      "canh-mai-the",
      "goc-loc",
      "cuon-chuc-mung-nam-moi",
      "le-trai",
      "le-phai",
      "canh-mai-goc",
      "rai-ca-li-xi",
    ];
    expect(sum(withoutDup([...pageA, ...PR_B]))).toBeLessThanOrEqual(80 * 1024);
  });

  it("trang chủ (Hero tối rộng) và /venues/[slug] cộng hình PR B vẫn ≤ 80 KB", () => {
    const hero = ["hero-toi-rong-dong", "hero-toi-rong-nen-day", "de-canh-bep", "lan-mua"];
    const guest = ["le-trai", "le-phai", "canh-dao-goc", "rai-ca-li-xi"];
    expect(sum(withoutDup([...hero, ...guest, ...PR_B]))).toBeLessThanOrEqual(80 * 1024);
    const hero2 = ["hero-sang-rong-dong", "hero-sang-rong-nen-day", "de-om-mai"];
    expect(sum(withoutDup([...hero2, ...guest, ...PR_B]))).toBeLessThanOrEqual(80 * 1024);
  });
});

describe("móc ở TSX (TC-1721, TC-1725)", () => {
  it.each([
    ["features/admin-dashboard/components/dashboard-header.tsx", "head-admin"],
    ["features/admin-dashboard/components/admin-dashboard-page.tsx", "head-admin"],
    ["features/live-chat/components/inbox-shell.tsx", "head-inbox"],
  ])("%s có data-season-frame=%s trên div page-head (Noel giữ nguyên slot)", (file, frame) => {
    const text = src(file);
    expect(text).toContain(`data-season-frame="${frame}"`);
    expect(text).toContain('data-season-slot="page-head"');
  });
  it.each([
    ["features/staff-schedule/components/staff-schedule-page.tsx", "head-staff"],
    ["features/tasks/components/my-tasks-page.tsx", "head-tasks"],
    ["features/my-bookings/components/my-bookings-heading.tsx", "head-bookings"],
    ["app/staff/page.tsx", "head-staff"],
    ["app/staff/tasks/page.tsx", "head-tasks"],
  ])("%s truyền frame=%s cho PageHeader", (file, frame) => {
    expect(src(file)).toContain(`frame="${frame}"`);
  });
  it.each(["app/staff/page.tsx", "app/staff/tasks/page.tsx"])(
    "%s: PageHeader trong Suspense fallback có season (lớp relative như trang thật)",
    (file) => {
      expect(src(file)).toMatch(/<PageHeader season frame="head-/);
    },
  );
  it("trang ngoài phạm vi (scan, tài khoản) không có frame head-*", () => {
    for (const file of [
      "features/check-in/components/scan-page.tsx",
      "features/account/components/profile-page.tsx",
      "features/account/components/password-page.tsx",
      "features/account/components/ai-page.tsx",
    ])
      expect(src(file), file).not.toMatch(/head-(admin|staff|tasks|inbox|bookings)/);
  });
});
