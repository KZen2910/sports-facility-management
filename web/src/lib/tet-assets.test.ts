import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

// public/themes/tet.css và public/themes/tet/*.vN.svg (tet-theme FE-7, design 4.3 và 4.5). Khung: mỗi PR sau chỉ
// thêm luật / hình mới, test này giữ tiền tố, danh sách slot cho phép và ngân sách dung lượng.

const root = join(__dirname, "..", "..");
const themesDir = join(root, "public", "themes");
const css = readFileSync(join(themesDir, "tet.css"), "utf8");
const plusCss = readFileSync(join(themesDir, "tet-plus.css"), "utf8");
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
// tet-plus.css (tet-nang-cao, ADR-0038, BR-02): thêm các slot Noel đã gắn sẵn cho 12 điểm; slot chỉ Noel còn lại
// (page-head, venue-card, ...) vẫn cấm. tet.css KHÔNG được chứa các slot mới này (đúng ranh giới file).
const PLUS_SLOTS = new Set([
  "logo",
  "search",
  "filters",
  "price-table",
  "booking-steps",
  "cost",
  "contact",
  "footer",
  "sidebar",
  "gift-grid",
  "nav",
]);
const PLUS_DECOS = new Set(["tet-loc-goc"]);
const PLUS_FRAMES = new Set([
  "head-admin",
  "head-staff",
  "head-tasks",
  "head-inbox",
  "head-bookings",
]);
const STILL_NOEL_ONLY = [
  "page-head",
  "venue-card",
  "venue-grid",
  "venue-hero-hat",
  "empty-otter-gift",
];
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
const plusRules = rulesOf(plusCss);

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

describe.each([
  ["tet.css", css, rules],
  ["tet-plus.css", plusCss, plusRules],
] as const)("%s", (fileName, css, rules) => {
  const plus = fileName === "tet-plus.css";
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
      expect(rule.body, rule.selector).not.toMatch(
        /\b(padding|margin)(-[a-z-]+)?\s*:|\b(row-|column-)?gap\s*:/,
      );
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
      if (plus) {
        expect(STILL_NOEL_ONLY, slot).not.toContain(slot);
        expect(PLUS_SLOTS.has(slot) || ALLOWED_SLOTS.has(slot), `slot ${slot}`).toBe(true);
      } else {
        expect(NOEL_ONLY_SLOTS, slot).not.toContain(slot);
        expect(ALLOWED_SLOTS.has(slot), `slot ${slot}`).toBe(true);
      }
    }
    for (const [, deco] of css.matchAll(/data-season-deco="([^"]+)"/g))
      expect(ALLOWED_DECOS.has(deco) || (plus && PLUS_DECOS.has(deco)), `deco ${deco}`).toBe(true);
    for (const [, frame] of css.matchAll(/data-season-frame="([^"]+)"/g))
      expect(ALLOWED_FRAMES.has(frame) || (plus && PLUS_FRAMES.has(frame)), `frame ${frame}`).toBe(
        true,
      );
    for (const [, part] of css.matchAll(/data-season-part="([^"]+)"/g))
      expect(part, part).toMatch(/^tet(-dinh-mui)?$/);
  });

  it("TC-1543 không có hiệu ứng nhấp nháy / dây đèn; url() trỏ tới file có thật dưới tet/", () => {
    // tet.css cấm cả "bulb"; tet-plus.css dùng [data-step-bulb] (tiến trình) nên chỉ cấm vòng lặp / nhấp nháy
    expect(css).not.toMatch(
      plus ? /infinite|blink|string-lights|snowfall/i : /blink|bulb|string-lights|snowfall/i,
    );
    for (const [, file] of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      expect(file, file).toMatch(/^tet\/[\w-]+\.v\d+\.svg$/);
      expect(svgFiles, file).toContain(file.replace("tet/", ""));
    }
  });

  it("TC-1544 ngân sách: tet.css ≤ 7 KB gzip (TQ-4); tet-plus.css ≤ 6 KB; tổng hai file ≤ 13 KB", () => {
    expect(gz(css)).toBeLessThanOrEqual((plus ? 6 : 7) * 1024);
    expect(gz(readFileSync(join(themesDir, "tet.css"))) + gz(plusCss)).toBeLessThanOrEqual(
      13 * 1024,
    );
  });
});

/** Nội dung các khối `@media (...) { ... }` có điều kiện chứa `needle` (cân ngoặc), đã bỏ chú thích. */
function mediaBlocks(text: string, needle: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf(`@media (${needle})`, from);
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

describe("tet-plus.css: chuyển động, hình, màu (tet-nang-cao design 6)", () => {
  const bare = plusCss.replace(/\/\*[\s\S]*?\*\//g, "");
  const motion = mediaBlocks(bare, "prefers-reduced-motion: no-preference");
  const outside = motion.reduce((rest, block) => rest.replace(block, ""), bare);
  const guarded = motion.join("\n");

  it("TC-1596 mọi animation / transition nằm trong no-preference và dưới tiền tố site_fx", () => {
    expect(motion.length).toBeGreaterThan(0);
    expect(outside).not.toMatch(/\b(animation|transition)\s*:/);
    for (const rule of guarded.matchAll(/([^{}]+)\{[^{}]*\b(?:animation|transition)\s*:/g))
      expect(rule[1], rule[1]).toMatch(/\[data-season-scope="site_fx"\]/);
  });

  it("TC-1596 animation hữu hạn, mỗi chu kỳ ≥ 1 s, tổng ≤ 5 s; transition nắp bao ≤ 0,3 s", () => {
    for (const [, name, dur, count] of guarded.matchAll(
      /animation:\s*([\w-]+)\s+([\d.]+)s\s+[\w-]+\s+(\d+|infinite)/g,
    )) {
      expect(count, name).not.toBe("infinite");
      expect(Number(dur), name).toBeGreaterThanOrEqual(1);
      expect(Number(dur) * Number(count), name).toBeLessThanOrEqual(5);
    }
    expect(guarded).toMatch(/animation:\s*tet-quang-buoc 1s ease-in-out 5 alternate/);
    for (const [, dur] of guarded.matchAll(/transition:[^;]*?\s([\d.]+)s/g))
      expect(Number(dur)).toBeLessThanOrEqual(0.3);
  });

  it("TC-1596 luật ô giờ (gift-grid) chỉ dưới site_fx; không luật cho ô Nghỉ / Đã qua / < 1 giờ", () => {
    for (const rule of rulesOf(plusCss).filter((r) => r.selector.includes("gift-grid")))
      for (const part of splitTop(rule.selector))
        expect(part, part).toMatch(/^html\[data-season="tet"\]\[data-season-scope="site_fx"\]/);
    expect(plusCss).not.toMatch(/data-slot-(?:status|view)="(?:unavailable|past|too-short)"/);
  });

  it("TC-1596 góc bộ lọc chỉ có ≥ 1024 px (nằm trong @media (min-width: 1024px)); ngoài khối đó goc-loc chỉ dùng cho khung ô tìm sân / bảng giá", () => {
    const blocks = mediaBlocks(bare, "min-width: 1024px");
    expect(blocks.join("\n")).toMatch(/\[data-season-slot="filters"\][^{]*\{[^}]*goc-loc/);
    // Gỡ từng khối (có thể có nhiều khối ≥ 1024 px, PR B thêm một khối)
    const rest = blocks.reduce((acc, block) => acc.replace(block, ""), bare);
    expect(rest).not.toContain('data-season-slot="filters"');
    for (const rule of rulesOf(rest).filter((r) => r.body.includes("goc-loc")))
      expect(rule.selector).toMatch(/price-table|search/);
  });

  it("TC-1597 hình nắp bao chỉ được tham chiếu dưới site_fx (SITE không tải)", () => {
    for (const rule of rulesOf(plusCss).filter((r) => r.body.includes("nap-bao")))
      expect(rule.selector).toMatch(/\[data-season-scope="site_fx"\]/);
  });

  it("TC-1598 AA: #FFF8EC trên #8E0E1C (nhãn Cao điểm) ≥ 4,5 theo màu đọc từ tet-plus.css", () => {
    const peak = rulesOf(plusCss).find((r) => r.selector.includes('data-price-tier="peak"'));
    expect(peak).toBeDefined();
    const fg = /color:\s*(#[0-9a-f]{6})/i.exec(peak?.body ?? "")?.[1] ?? "";
    const bg = /,\s*(#[0-9a-f]{6});?\s*$/im.exec(peak?.body ?? "")?.[1] ?? "";
    expect(fg).toBe("#fff8ec");
    expect(bg).toBe("#8e0e1c");
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("TC-1598 AA: chữ số / dấu tích #FFF8EC trên đèn lồng đỏ #C8102E ≥ 4,5", () => {
    expect(contrastRatio("#fff8ec", "#c8102e")).toBeGreaterThanOrEqual(4.5);
    expect(readFileSync(join(svgDir, "den-buoc.v1.svg"), "utf8")).toContain("#C8102E");
  });

  it("TC-1599 mọi màu trong tet-plus.css thuộc bảng BR-06 (hoặc trong suốt / xám của ô Đã đặt)", () => {
    const allowed = new Set([
      "#c8102e",
      "#8e0e1c",
      "#f5c518",
      "#c8962e",
      "#1a1210",
      "#fff8ec",
      "#e4dac8", // nút niêm ô Đã đặt (preview)
      "#404040", // tâm nút niêm, Sáng
      "#525252", // tâm nút niêm, Tối
    ]);
    for (const [, hex] of bare.matchAll(/(#[0-9a-f]{6})\b/gi))
      expect(allowed.has(hex.toLowerCase()), hex).toBe(true);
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

  it("TC-1594 mọi file trong public/themes/tet đều do tet-assets.mjs sinh ra (không file mồ côi)", () => {
    const names = execFileSync(process.execPath, ["scripts/tet-assets.mjs", "--list"], {
      cwd: join(__dirname, "..", ".."),
      encoding: "utf8",
    })
      .split(/\r?\n/)
      .filter(Boolean);
    expect(names.length).toBeGreaterThan(30);
    const orphans = allSvgFiles.filter((f) => !names.includes(f.replace(/\.v\d+\.svg$/, "")));
    expect(orphans).toEqual([]);
    // và mỗi đích đều có file
    for (const n of names)
      expect(
        allSvgFiles.some((f) => f.startsWith(`${n}.v`)),
        n,
      ).toBe(true);
  });

  it("TC-1594 nền tĩnh của Hero có width / height ở gốc <svg> (Firefox: viewBox trần cho naturalWidth 0)", () => {
    for (const f of svgFiles.filter((x) => /^hero-.*-nen-/.test(x))) {
      const root = /^<svg\b[^>]*>/.exec(read(f))?.[0] ?? "";
      const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(root);
      expect(root, f).toContain(`width="${vb?.[1]}" height="${vb?.[2]}"`);
    }
  });

  it("TC-1594 TC-1621 tên đúng dạng; không phần tử cấm (script, style, filter, image, on*, href ngoài); không title / aria-label", () => {
    for (const file of svgFiles) {
      expect(file, file).toMatch(/^[a-z0-9-]+\.v\d+\.svg$/);
      expect(read(file), file).not.toMatch(
        /<script|<style|foreignObject|<filter|feTurbulence|<image|<text|data:image|<title|aria-label|\son[a-z]+\s*=|href="(?!#)|xlink:href/i,
      );
    }
  });

  /** Một Hero: lớp động + nền tĩnh lớn nhất của khổ đó. */
  const heroOf = (mode: string, size: string, ...rest: string[]) => [
    `hero-${mode}-${size}-dong`,
    `hero-${mode}-${size}-nen-day`,
    ...rest,
  ];

  it("TC-1594 hình PR A tet-nang-cao ≤ trần của design 4.7 và đều được tet-plus.css tham chiếu", () => {
    const cap: Record<string, number> = {
      "nap-bao": 1,
      "bong-mai": 1,
      "den-buoc": 1,
      "den-buoc-tat": 1,
      "goc-loc": 1,
      "chi-phi": 4,
      "canh-mai-the": 4,
    };
    for (const [name, max] of Object.entries(cap)) {
      expect(size(name), name).toBeLessThanOrEqual(max * 1024);
      expect(plusCss, name).toContain(`tet/${name}.v1.svg`);
    }
  });

  it("TC-1594 ca nặng nhất /booking/new (SITE_FX) của PR A ≤ 80 KB cộng bông mai và hình mới", () => {
    expect(
      sum([
        "bong-mai",
        "nap-bao",
        "vien-othoi",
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
      ]),
    ).toBeLessThanOrEqual(80 * 1024);
  });

  it("TC-1594 mỗi hình ≤ 8 KB gzip (câu đối, lề, nhân vật ≤ 11 KB); mỗi Hero (cảnh + nhân vật) ≤ 40 KB", () => {
    for (const file of svgFiles) {
      if (file.startsWith("hero-")) {
        expect(gz(read(file)), file).toBeLessThanOrEqual(22 * 1024); // từng file Hero (tổng xét bên dưới)
        continue;
      }
      expect(gz(read(file)), file).toBeLessThanOrEqual((BIG.test(file) ? 11 : 8) * 1024);
    }
    expect(sum(heroOf("sang", "rong", "de-om-mai"))).toBeLessThanOrEqual(40 * 1024);
    expect(sum(heroOf("toi", "rong", "de-canh-bep", "lan-mua"))).toBeLessThanOrEqual(40 * 1024);
    expect(sum(heroOf("sang", "hep", "de-chap-tay"))).toBeLessThanOrEqual(40 * 1024);
    expect(sum(heroOf("toi", "hep", "de-chap-tay"))).toBeLessThanOrEqual(40 * 1024);
  });

  it("TC-1594 tổng hình khi mở một trang, một chế độ ≤ 80 KB gzip (ca nặng nhất của từng trang)", () => {
    expect(
      sum([
        ...heroOf("toi", "rong"),
        "de-canh-bep",
        "lan-mua",
        "le-trai",
        "le-phai",
        "canh-dao-goc",
        "rai-ca-li-xi",
      ]),
    ).toBeLessThanOrEqual(80 * 1024);
    expect(
      sum([
        ...heroOf("sang", "rong", "de-om-mai"),
        "le-trai",
        "le-phai",
        "canh-mai-goc",
        "rai-ca-li-xi",
      ]),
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

  it("TC-1594 Hero Sáng chỉ giữ nền B (nền tĩnh); lớp động giữ class cho hiệu ứng đợt B (roi, lac, lua, sao, hoi...)", () => {
    for (const size of ["rong", "hep"]) {
      const still = read(named(`hero-sang-${size}-nen-day`));
      expect(still).not.toMatch(/nen-a|nen-c/);
      expect(still).toContain('class="nen nen-b"');
      const live = read(named(`hero-sang-${size}-dong`));
      expect(live).toContain('class="roi"');
      expect(live).toContain('class="lac"');
      expect(live).not.toContain('class="nen'); // nền không nằm trong DOM
    }
    const night = read(named("hero-toi-rong-dong"));
    for (const cls of ["lua-nhom", "lua lua1", "quang", "than", "hoi", "sao"])
      expect(night, cls).toContain(`class="${cls}`);
  });

  it("TC-1644 lớp động giữ mục tiêu GSAP (bánh, cành hoa, lửa) và id cũ; nền tĩnh không có phần tử động", () => {
    expect(read(named("hero-sang-rong-dong"))).toMatch(/id="hero-sang-rong-banh"/);
    for (const [mode, size] of [
      ["sang", "rong"],
      ["toi", "rong"],
      ["sang", "hep"],
      ["toi", "hep"],
    ]) {
      expect(read(named(`hero-${mode}-${size}-dong`)), `${mode} ${size}`).toMatch(
        new RegExp(`id="hero-${mode}-${size}-canh-hoa"`),
      );
      for (const variant of size === "rong" ? ["day", "nua", "ben"] : ["day"]) {
        const still = read(named(`hero-${mode}-${size}-nen-${variant}`));
        expect(still, variant).not.toMatch(/class="(?:lac|roi|sao|quang|lua|than|hoi|canh-roi)\b/);
        expect(still, variant).not.toMatch(/-banh"/);
      }
    }
    expect(read(named("hero-toi-rong-dong"))).toMatch(/class="lua-nhom"/);
  });

  it("TC-1644 số phần tử trong DOM khi đổi Sáng / Tối giảm mạnh: lớp động ≤ 40% bản nguyên khối cũ", () => {
    const count = (file: string) => (read(file).match(/<[a-zA-Z]/g) ?? []).length;
    const old = { "sang-rong": 868, "toi-rong": 678, "sang-hep": 235, "toi-hep": 285 };
    const limit = { "sang-rong": 160, "toi-rong": 290, "sang-hep": 60, "toi-hep": 130 };
    for (const [key, before] of Object.entries(old)) {
      const after = count(named(`hero-${key}-dong`));
      expect(after, key).toBeLessThanOrEqual(limit[key as keyof typeof limit]);
      expect(after / before, key).toBeLessThanOrEqual(0.4);
    }
  });

  it("TC-1644 các bản nền tĩnh theo khổ: ben bỏ các nhóm CSS từng ẩn; nua dùng chung cho hai nửa; mặt trăng nằm ở lớp inline (CSS ẩn được ở nửa trái)", () => {
    const toi = (v: string) => read(named(`hero-toi-rong-nen-${v}`));
    for (const v of ["day", "nua", "ben"]) expect(toi(v), v).not.toContain('class="trang"');
    expect(read(named("hero-toi-rong-dong"))).toContain('class="trang"');
    expect(toi("ben")).not.toMatch(/-(cay-li-xi|bep)"/);
    const sang = (v: string) => read(named(`hero-sang-rong-nen-${v}`));
    expect(sang("ben")).not.toMatch(/-(cay-quat|mam)"/);
    for (const v of ["nua", "ben"])
      expect((sang(v).match(/<rect/g) ?? []).length, v).toBeLessThan(
        (sang("day").match(/<rect/g) ?? []).length,
      );
  });

  it("TC-1621 chạy lại tet-assets.mjs ra đúng file cũ (không ghi gì mới, thoát mã 0)", () => {
    const out = execFileSync(process.execPath, [join(root, "scripts", "tet-assets.mjs")], {
      encoding: "utf8",
    });
    expect(out).not.toContain("đã ghi");
    expect(out).toContain("giống nguồn");
  });
});
