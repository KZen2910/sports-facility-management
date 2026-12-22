import { execFileSync } from "node:child_process";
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
  "qr-card",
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
  "hero-tet-fw",
  "empty-tet",
  "tet-loading",
  "otter-tet",
  "tet-gap",
  "tet-corner",
  "tet-lixi-lid",
  "tet-lixi-bag",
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
const allSvgFiles = existsSync(svgDir) ? readdirSync(svgDir).filter((f) => f.endsWith(".svg")) : [];
/** Bản mới nhất của từng hình: bản cũ (vN trước đó) giữ nguyên trong thư mục vì cache bất biến 1 năm (B-13). */
const svgFiles = allSvgFiles.filter((f) => {
  const [, base, version] = /^(.+)\.v(\d+)\.svg$/.exec(f) ?? [];
  return (
    !base ||
    !allSvgFiles.some(
      (g) => g.startsWith(`${base}.v`) && Number(/\.v(\d+)\.svg$/.exec(g)?.[1]) > Number(version),
    )
  );
});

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
      if (
        !rule.selector.includes("[data-season-deco=") &&
        !rule.selector.includes('"scan-idle"') &&
        !rule.selector.endsWith(".tet-cd")
      )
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

describe("hình tet/*.vN.svg (N1: tài sản, ngân sách)", () => {
  const read = (file: string) => readFileSync(join(svgDir, file), "utf8");
  const named = (name: string) =>
    svgFiles.find((f) => f.startsWith(`${name}.v`)) ?? `${name}.v?.svg`;
  const size = (name: string) => gz(read(named(name)));
  const sum = (names: string[]) => names.reduce((total, n) => total + size(n), 0);
  // Hình có trần riêng (design 4.5: SVG nhỏ ≤ 8 KB, ngoại lệ câu đối, lề, nhân vật ≤ 11 KB); Hero tính theo chế độ
  const BIG = /^(cuon-|le-|de-|lan-|rai-ca-)/;

  it("TC-1594 TC-1621 tên đúng dạng; không phần tử cấm (script, style, filter, image, on*, href ngoài); không title / aria-label", () => {
    for (const file of svgFiles) {
      expect(file, file).toMatch(/^[a-z0-9-]+\.v\d+\.svg$/);
      expect(read(file), file).not.toMatch(
        /<script|<style|foreignObject|<filter|feTurbulence|<image|<text|data:image|<title|aria-label|\son[a-z]+\s*=|href="(?!#)|xlink:href/i,
      );
    }
  });

  it("TC-1594 mỗi hình ≤ 8 KB gzip (câu đối, lề, nhân vật ≤ 11 KB); mỗi Hero (cảnh + nhân vật) ≤ 40 KB", () => {
    for (const file of svgFiles) {
      if (file.startsWith("hero-")) continue;
      expect(gz(read(file)), file).toBeLessThanOrEqual((BIG.test(file) ? 11 : 8) * 1024);
    }
    expect(sum(["hero-sang-rong", "de-om-mai"])).toBeLessThanOrEqual(40 * 1024);
    expect(sum(["hero-toi-rong", "de-canh-bep", "lan-mua"])).toBeLessThanOrEqual(40 * 1024);
    expect(sum(["hero-sang-hep", "de-chap-tay"])).toBeLessThanOrEqual(40 * 1024);
    expect(sum(["hero-toi-hep", "de-chap-tay"])).toBeLessThanOrEqual(40 * 1024);
  });

  it("TC-1594 tổng hình khi mở một trang, một chế độ ≤ 80 KB gzip (ca nặng nhất của từng trang)", () => {
    expect(
      sum([
        "hero-toi-rong",
        "de-canh-bep",
        "lan-mua",
        "le-trai",
        "le-phai",
        "canh-dao-goc",
        "rai-ca-li-xi",
      ]),
    ).toBeLessThanOrEqual(80 * 1024);
    expect(
      sum(["hero-sang-rong", "de-om-mai", "le-trai", "le-phai", "canh-mai-goc", "rai-ca-li-xi"]),
    ).toBeLessThanOrEqual(80 * 1024);
    expect(
      sum([
        "cuon-chuc-mung-nam-moi",
        "cuon-an-khang-thinh-vuong",
        "le-trai",
        "le-phai",
        "canh-mai-goc",
        "rai-ca-li-xi",
        "rai-ca-cau-doi",
        "rai-ca-canh-dao",
      ]),
    ).toBeLessThanOrEqual(80 * 1024);
  });

  it("TC-1621 id không trùng giữa hai file bất kỳ; url(#) và href=# luôn trỏ tới id cùng file", () => {
    const owner = new Map<string, string>();
    for (const file of svgFiles) {
      const text = read(file);
      const ids = [...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, `${file}: id lặp trong file`).toBe(ids.length);
      for (const id of ids) {
        expect(owner.has(id), `id ${id} trùng giữa ${owner.get(id)} và ${file}`).toBe(false);
        owner.set(id, file);
      }
      for (const m of text.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g))
        expect(ids, `${file}: tham chiếu #${m[1] ?? m[2]} không có đích`).toContain(m[1] ?? m[2]);
    }
  });

  it("TC-1622 đủ 12 câu đối cuộn; mỗi chữ có mask với đoạn .seg[pathLength=1] kèm --t, --d; mask đánh số m1…mN", () => {
    const cuon = svgFiles.filter((f) => f.startsWith("cuon-"));
    expect(cuon).toHaveLength(12);
    for (const file of cuon) {
      const text = read(file);
      const masks = [...text.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
      const words = [...text.matchAll(/<path class="net"/g)].length;
      expect(words, file).toBeGreaterThanOrEqual(2);
      expect(masks, file).toHaveLength(words);
      const base = file.replace(/\.v\d+\.svg$/, "");
      masks.forEach((id, i) => expect(id).toBe(`${base}-m${i + 1}`));
      expect(text, file).toContain('<path class="seg" pathLength="1"');
      expect(text, file).toMatch(/--t:[\d.]+s;--d:[\d.]+s/);
    }
  });

  it("TC-1594 Hero Sáng chỉ giữ nền B; giữ class cho hiệu ứng đợt B (roi, lac, lua, sao, hoi...)", () => {
    for (const name of ["hero-sang-rong", "hero-sang-hep"]) {
      const text = read(named(name));
      expect(text).not.toMatch(/nen-a|nen-c/);
      expect(text).toContain('class="nen nen-b"');
      expect(text).toContain('class="roi"');
      expect(text).toContain('class="lac"');
    }
    const night = read(named("hero-toi-rong"));
    for (const cls of ["lua-nhom", "lua lua1", "quang", "than", "hoi", "sao"])
      expect(night, cls).toContain(`class="${cls}`);
  });

  it("TC-1621 chạy lại tet-assets.mjs ra đúng file cũ (không ghi gì mới, thoát mã 0)", () => {
    const out = execFileSync(process.execPath, [join(root, "scripts", "tet-assets.mjs")], {
      encoding: "utf8",
    });
    expect(out).not.toContain("đã ghi");
    expect(out).toContain("giống nguồn");
  });
});
