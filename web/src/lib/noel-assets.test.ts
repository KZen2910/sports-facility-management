import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contrastRatio, luminance } from "@/lib/contrast";

const root = join(__dirname, "..", "..");
const themesDir = join(root, "public", "themes");
const css = readFileSync(join(themesDir, "noel.css"), "utf8");
const globalsCss = readFileSync(join(root, "src", "app", "globals.css"), "utf8");
const PREFIX =
  'html[data-season="noel"]:is([data-season-scope="site"],[data-season-scope="site_fx"])';
const FX_PREFIX = 'html[data-season="noel"][data-season-scope="site_fx"]';

type Rule = { selector: string; body: string };
type FlatRule = Rule & { inMedia: boolean; media: string };
/** Luật phẳng, kể cả luật nằm trong @media (giữ điều kiện `media`). */
function rulesOf(text: string): FlatRule[] {
  const out: FlatRule[] = [];
  const walk = (src: string, media: string) => {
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
      if (head.startsWith("@media")) walk(body, head);
      else if (!head.startsWith("@keyframes"))
        out.push({ selector: head, body, inMedia: media !== "", media });
      i = j + 1;
    }
  };
  walk(text, "");
  return out;
}
const rules = rulesOf(css);

/** Tách danh sách selector theo dấu phẩy NGOÀI ngoặc (bỏ qua phẩy trong :is(...)). */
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

/** Thời lượng "1s" / ".6s" / "150ms" → giây. */
const seconds = (text: string): number =>
  text.endsWith("ms") ? parseFloat(text) / 1000 : parseFloat(text);

/** `animation: <tên> <thời lượng> <easing> <số lần | infinite> [alternate]` → thông số. */
function parseAnimation(body: string) {
  const m = /animation:\s*([\w-]+)\s+([\d.]+m?s)\s+[\w-]+\s+(\d+|infinite)(\s+alternate)?/.exec(
    body,
  );
  if (!m) return null;
  return {
    name: m[1],
    duration: seconds(m[2]),
    count: m[3] === "infinite" ? Infinity : Number(m[3]),
    alternate: Boolean(m[4]),
  };
}

const ruleFor = (needle: string, pred: (r: FlatRule) => boolean = () => true): FlatRule =>
  rules.find((r) => r.selector.includes(needle) && pred(r))!;

// Mọi file ảnh Hero (design 5, hình 1-5): thiếu bất kỳ hình nào thì KHÔNG bật cảnh Hero (BR-11)
const HERO_DAY = ["hero-tree-day", "hero-sun"];
const HERO_NIGHT = ["hero-tree-night", "hero-tree-lights", "hero-moon"];
const HERO_FILES = [...HERO_DAY, ...HERO_NIGHT].map((n) => `${n}.v1.svg`);
const gz = (file: string): number => gzipSync(readFileSync(file)).length;

/** Các url() trong CSS trỏ tới file KHÔNG có trong danh sách file. */
function missingUrls(text: string, files: readonly string[]): string[] {
  return [...text.matchAll(/url\(["']?noel\/([^"')]+)["']?\)/g)]
    .map((m) => m[1])
    .filter((f) => !files.includes(f));
}

describe("noel.css", () => {
  it("TC-434 mọi selector bắt đầu bằng tiền tố mùa; không biến màu", () => {
    expect(rules.length).toBeGreaterThan(10);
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
  });

  it("TC-434 không padding / margin / gap trên phần tử thật; width / height / inset chỉ ở pseudo hoặc [data-season-deco]", () => {
    for (const rule of rules) {
      if (/::(before|after)/.test(rule.selector)) continue;
      expect(rule.body, rule.selector).not.toMatch(/\b(padding|margin|gap|row-gap)\s*:/);
      if (!rule.selector.includes("[data-season-deco="))
        expect(rule.body, rule.selector).not.toMatch(/\b(width|height|inset)\s*:/);
    }
  });

  it("TC-434 [data-season-deco] chỉ dành cho phần tử RỖNG (hero-*, gift-box, gift-lid, qr-gap); phần tử có nội dung dùng data-season-slot", () => {
    const names = new Set([...css.matchAll(/\[data-season-deco="([^"]+)"\]/g)].map((m) => m[1]));
    for (const name of names)
      expect(name, name).toMatch(/^(hero-[a-z-]+|gift-box|gift-lid|qr-gap)$/);
  });

  it("TC-375, TC-491 không có luật tuyết rơi mới", () => {
    expect(css).not.toMatch(/snowfall|snowflake|season-snow/i);
  });

  it("TC-491 phần chỉ SITE_FX dùng đúng [data-season-scope=site_fx]", () => {
    const fx = rules.filter((r) => splitTop(r.selector).some((p) => p.startsWith(FX_PREFIX)));
    expect(fx.length).toBeGreaterThan(0);
    for (const rule of fx) expect(rule.selector).toMatch(/hero-|gift-/);
  });

  it("TC-458 mũ thẻ cụm sân 42-48 px, chồi ≤ 24, ở lớp bọc ngoài, luôn trên thẻ", () => {
    const hat = rules.find((r) => r.selector.endsWith('[data-season-slot="venue-card"]::before'))!;
    expect(hat.body).toContain("pointer-events: none");
    expect(hat.body).toMatch(/z-index:\s*1\b/);
    const top = Number(/top:\s*(-?\d+)px/.exec(hat.body)![1]);
    const left = Number(/left:\s*(-?\d+)px/.exec(hat.body)![1]);
    const width = Number(/width:\s*(\d+)px/.exec(hat.body)![1]);
    const rotate = Number(/rotate\((-?\d+)deg\)/.exec(hat.body)![1]);
    expect(-top).toBeLessThanOrEqual(24);
    expect(-top).toBeGreaterThan(16);
    expect(-left).toBeLessThanOrEqual(6);
    expect(width).toBeGreaterThanOrEqual(42);
    expect(width).toBeLessThanOrEqual(48);
    expect(rotate).toBeLessThanOrEqual(-15);
    expect(rotate).toBeGreaterThanOrEqual(-20);
  });

  it("TC-458 không còn luật mũ lùi ra sau khi focus; có vòng focus ::after z-index lớn hơn mũ", () => {
    expect(
      rules.some((r) =>
        r.selector.endsWith('[data-season-slot="venue-card"]:focus-within::before'),
      ),
    ).toBe(false);
    const hat = rules.find((r) => r.selector.endsWith('[data-season-slot="venue-card"]::before'))!;
    const ring = rules.find((r) =>
      r.selector.endsWith('[data-season-slot="venue-card"]:focus-within::after'),
    )!;
    expect(ring).toBeDefined();
    const hatZ = Number(/z-index:\s*(\d+)/.exec(hat.body)![1]);
    const ringZ = Number(/z-index:\s*(\d+)/.exec(ring.body)![1]);
    expect(ringZ).toBeGreaterThan(hatZ);
    expect(ring.body).toContain("pointer-events: none");
    expect(ring.body).toContain("var(--ring)");
  });

  it("TC-458 mũ trang chi tiết ở ::before của lớp bọc venue-hero-hat (72 px >= lg, 48 px < lg), tràn ≤ 24; tuyết góc ảnh còn", () => {
    expect(
      rules.some((r) => r.selector.endsWith('[data-season-slot="venue-hero-cover"]::before')),
    ).toBe(false);
    const hats = rules.filter((r) =>
      r.selector.endsWith('[data-season-slot="venue-hero-hat"]::before'),
    );
    const small = hats.find((r) => !r.inMedia)!;
    const large = hats.find((r) => r.inMedia)!;
    expect(Number(/width:\s*(\d+)px/.exec(small.body)![1])).toBe(48);
    expect(Number(/width:\s*(\d+)px/.exec(large.body)![1])).toBe(72);
    expect(large.media).toContain("min-width: 1024px");
    expect(small.body).toContain("pointer-events: none");
    const top = Number(/top:\s*(-?\d+)px/.exec(small.body)![1]);
    const leftSmall = Number(/left:\s*(-?\d+)px/.exec(small.body)![1]);
    const leftLarge = Number(/left:\s*(-?\d+)px/.exec(large.body)![1]);
    expect(-top).toBeLessThanOrEqual(24);
    expect(-leftSmall).toBeLessThanOrEqual(12);
    expect(-leftLarge).toBeLessThanOrEqual(24);
    expect(css).toContain('[data-season-slot="venue-hero-cover"]::after');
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

  it("TC-482/483 Hero: không còn cây tree-gifts ở [data-season-slot=hero]::after", () => {
    expect(rules.some((r) => r.selector.includes('[data-season-slot="hero"]'))).toBe(false);
  });

  it("TC-485 đèn cây Hero: ≤ 5 s, lặp lẻ + alternate, chu kỳ ≥ 1 s, chỉ dưới html.dark; biên độ 0,55 → 1", () => {
    const rule = ruleFor('[data-season-deco="hero-lights"]', (r) => r.body.includes("animation"));
    expect(rule.selector).toContain(".dark");
    expect(rule.inMedia).toBe(false);
    const anim = parseAnimation(rule.body)!;
    expect(anim.name).toBe("season-bulb");
    expect(anim.duration).toBeGreaterThanOrEqual(1);
    expect(anim.duration * anim.count).toBeLessThanOrEqual(5);
    expect(anim.count % 2).toBe(1);
    expect(anim.alternate).toBe(true);
    const keyframes =
      /@keyframes season-bulb\s*\{\s*from\s*\{\s*opacity:\s*([\d.]+);\s*\}\s*to\s*\{\s*opacity:\s*([\d.]+);/.exec(
        globalsCss,
      )!;
    expect([keyframes[1], keyframes[2]]).toEqual(["0.55", "1"]);
  });

  it("TC-486 bóng tiến trình: chỉ bước hiện tại nhấp nháy ≤ 5 s (lặp lẻ, alternate); bước xong sáng tĩnh; bước sau không quầng", () => {
    const animated = rules.filter(
      (r) =>
        !r.inMedia &&
        r.selector.includes("[data-step-bulb]::after") &&
        r.body.includes("animation"),
    );
    expect(animated.length).toBe(1);
    expect(animated[0].selector).toContain('[data-step-state="current"]');
    expect(animated[0].selector).not.toContain('[data-step-state="done"]');
    const anim = parseAnimation(animated[0].body)!;
    expect(anim.duration).toBeGreaterThanOrEqual(1);
    expect(anim.duration * anim.count).toBeLessThanOrEqual(5);
    expect(anim.count % 2).toBe(1);
    expect(anim.alternate).toBe(true);
    // todo không có luật nào
    expect(css).not.toContain('[data-step-state="todo"]');
  });

  it("TC-487 chuyển cảnh Hero 0.6 s chỉ dưới site_fx; mức site không có transition; giảm chuyển động tắt", () => {
    const withTransition = rules.filter(
      (r) => /hero-(day|night)/.test(r.selector) && r.body.includes("transition") && !r.inMedia,
    );
    expect(withTransition.length).toBe(1);
    expect(withTransition[0].selector).toContain(FX_PREFIX);
    expect(withTransition[0].selector).not.toContain('[data-season-scope="site"]');
    expect(withTransition[0].body).toMatch(/transition:\s*opacity\s+0?\.6s/);
    const off = rules.find(
      (r) => /hero-(day|night)/.test(r.selector) && r.inMedia && r.body.includes("transition"),
    )!;
    expect(off.media).toContain("prefers-reduced-motion: reduce");
    expect(off.body).toMatch(/transition:\s*none/);
  });

  it("TC-490 mọi animation / transition mới hữu hạn, có bản tắt khi giảm chuyển động, chỉ transform / opacity", () => {
    const motion = rules.filter((r) => !r.inMedia && /\b(animation|transition):/.test(r.body));
    expect(motion.length).toBeGreaterThan(0);
    const off = rules.filter(
      (r) => r.inMedia && r.media.includes("prefers-reduced-motion: reduce"),
    );
    for (const rule of motion) {
      // Dây đèn header đã có từ seasonal-themes (tắt bằng khối reduced-motion của globals.css)
      if (rule.selector.endsWith('[data-season-slot="nav"]::after')) continue;
      expect(rule.body, rule.selector).not.toContain("infinite");
      const isTransition = /transition:/.test(rule.body);
      if (isTransition)
        expect(rule.body, rule.selector).toMatch(/transition:\s*(transform|opacity)\b/);
      const disabled = off.some(
        (o) =>
          o.selector === rule.selector &&
          (isTransition ? /transition:\s*none/ : /animation:\s*none/).test(o.body),
      );
      expect(disabled, `thiếu bản tắt giảm chuyển động: ${rule.selector}`).toBe(true);
    }
  });

  it("TC-492 khung QR: trang trí chỉ ngoài hộp trắng, vành dùng mask, không phủ lên hộp trắng", () => {
    const frame = rules.filter((r) => r.selector.includes('[data-season-slot="qr-frame"]'));
    expect(frame.length).toBe(2);
    for (const rule of frame) {
      expect(rule.selector).toMatch(/::(before|after)$/);
      expect(rule.body).toContain("pointer-events: none");
      expect(rule.body).not.toMatch(/\bopacity\s*:/);
      expect(rule.body).not.toMatch(/background(-color)?:\s*(#|rgb|white)/);
    }
    const band = frame.find((r) => r.selector.endsWith("::before"))!;
    expect(band.body).toMatch(/inset:\s*-8px/);
    expect(band.body).toMatch(/padding:\s*8px/);
    expect(band.body).toContain("mask:");
    expect(band.body).toContain("exclude");
    const corners = frame.find((r) => r.selector.endsWith("::after"))!;
    const inset = Number(/inset:\s*-(\d+)px/.exec(corners.body)![1]);
    const sizes = [...corners.body.matchAll(/\/\s*(\d+)px\s+(\d+)px/g)].map((m) => Number(m[1]));
    expect(sizes).toHaveLength(2);
    // Mép trong của ảnh góc không vượt quá viền ngoài hộp trắng (inset - cỡ ≥ 0)
    for (const size of sizes) {
      expect(size).toBeLessThanOrEqual(36);
      expect(inset - size).toBeGreaterThanOrEqual(0);
    }
    expect(css).not.toMatch(/\[data-season-slot="qr-frame"\]\s+(img|svg|canvas)/);
  });

  it("thẻ Chi phí / Liên hệ: tất + cành thông 44x32, cành + chuông 40x30; ẩn dưới 360px", () => {
    const cost = ruleFor('[data-season-slot="cost"]::before', (r) => !r.inMedia);
    expect(cost.body).toContain("stocking-bough.v1.svg");
    expect(cost.body).toMatch(/width:\s*44px/);
    expect(cost.body).toMatch(/height:\s*32px/);
    expect(cost.body).toMatch(/top:\s*-10px/);
    expect(cost.body).toMatch(/right:\s*12px/);
    const contact = ruleFor('[data-season-slot="contact"]::before', (r) => !r.inMedia);
    expect(contact.body).toContain("bough-bell.v1.svg");
    expect(contact.body).toMatch(/width:\s*40px/);
    expect(contact.body).toMatch(/height:\s*30px/);
    const hide = rules.find((r) => r.inMedia && r.selector.includes('slot="contact"'))!;
    expect(hide.media).toContain("max-width: 359px");
    expect(hide.body).toContain("display: none");
    // Thẻ Chi phí không còn dùng stocking-candy (chỉ bộ lọc và đầu trang Hồ sơ còn dùng)
    expect(cost.body).not.toContain("stocking-candy");
  });

  it("bảng giá: viền kẹo gậy bằng mask, pointer-events none; nhãn Cao điểm (data-price-tier) có đuôi clip-path, không ảnh", () => {
    const border = ruleFor('[data-season-slot="price-table"]::before');
    expect(border.body).toContain("repeating-linear-gradient");
    expect(border.body).toContain("mask");
    expect(border.body).toContain("pointer-events: none");
    expect(border.body).not.toContain("url(");
    const tail = ruleFor('[data-season-slot="price-table"] [data-price-tier="peak"]');
    expect(tail.body).toContain("clip-path");
    expect(tail.body).not.toContain("url(");
  });

  it("cảnh Hero: trời / sao / cỏ là gradient, không url(); cảnh lớn ẩn dưới lg", () => {
    for (const name of ["hero-day", "hero-night"]) {
      const sky = rules.filter(
        (r) => r.selector.endsWith(`[data-season-deco="${name}"]`) && r.body.includes("gradient"),
      );
      expect(sky.length, name).toBe(1);
      expect(sky[0].body).not.toContain("url(");
    }
    const hide = rules.find(
      (r) => r.inMedia && r.selector.endsWith('[data-season-deco="hero-scene"]'),
    )!;
    expect(hide.media).toContain("max-width: 1023px");
    expect(hide.body).toContain("display: none");
  });

  it("cảnh Hero: ảnh Sáng chỉ dưới html:not(.dark), ảnh Tối chỉ dưới html.dark; biến thể kia chỉ khi data-season-warm (site_fx)", () => {
    for (const [name, file] of [
      ["hero-sun", "hero-sun"],
      ["hero-tree-day", "hero-tree-day"],
    ] as const) {
      const rule = ruleFor(`[data-season-deco="${name}"]`, (r) => r.body.includes(file));
      const parts = splitTop(rule.selector);
      expect(parts).toHaveLength(2);
      expect(parts[0]).toContain(":not(.dark)");
      expect(parts[1]).toContain(`${FX_PREFIX}[data-season-warm]`);
    }
    for (const [name, file] of [
      ["hero-moon", "hero-moon"],
      ["hero-tree-night", "hero-tree-night"],
      ["hero-lights", "hero-tree-lights"],
    ] as const) {
      const rule = ruleFor(`[data-season-deco="${name}"]`, (r) => r.body.includes(file));
      const parts = splitTop(rule.selector);
      expect(parts).toHaveLength(2);
      expect(parts[0]).toMatch(/\)\.dark /);
      expect(parts[1]).toContain(`${FX_PREFIX}[data-season-warm]`);
    }
  });

  it("cảnh Hero: vật sáng và cây ở góc phải, cây ≤ 180 px, cách mép phải 24 px; dải 375px: trăng / mặt trời 28 px, cây 56 px", () => {
    const tree = ruleFor('[data-season-deco="hero-scene"] :is(');
    const treeBody = rules.find((r) =>
      r.selector.includes('hero-scene"] :is([data-season-deco="hero-tree-day"]'),
    )!.body;
    expect(tree).toBeDefined();
    expect(Number(/height:\s*(\d+)px/.exec(treeBody)![1])).toBeLessThanOrEqual(180);
    expect(treeBody).toMatch(/right:\s*24px/);
    const sun = rules.find((r) =>
      r.selector.includes('hero-scene"] :is([data-season-deco="hero-sun"]'),
    )!;
    expect(sun.body).toMatch(/width:\s*72px/);
    expect(sun.body).toMatch(/right:\s*72px/);
    expect(sun.body).not.toMatch(/left:/);
    const smSun = rules.find((r) =>
      r.selector.includes('hero-scene-sm"] :is([data-season-deco="hero-sun"]'),
    )!;
    expect(smSun.body).toMatch(/width:\s*28px/);
    const smTree = rules.find((r) =>
      r.selector.includes('hero-scene-sm"] :is([data-season-deco="hero-tree-day"]'),
    )!;
    expect(smTree.body).toMatch(/height:\s*56px/);
  });

  it("TC-482/483 màu trời Hero (hex, không biến CSS): --chalk #F3F1E7 ≥ 4.5:1 trên mọi điểm dừng; trời Sáng đủ đậm", () => {
    for (const name of ["hero-day", "hero-night"]) {
      const rule = rules.find(
        (r) => r.selector.endsWith(`[data-season-deco="${name}"]`) && r.body.includes("gradient"),
      )!;
      expect(rule.body, name).not.toContain("var(");
      const stops = [
        ...new Set(
          [...rule.body.matchAll(/linear-gradient\(([^)]*)\)/g)].flatMap((m) =>
            [...m[1].matchAll(/#[0-9a-f]{6}\b/gi)].map((c) => c[0]),
          ),
        ),
      ];
      expect(stops.length, name).toBeGreaterThanOrEqual(3);
      for (const hex of stops) {
        expect(contrastRatio("#F3F1E7", hex), `${name} ${hex}`).toBeGreaterThanOrEqual(4.5);
        if (name === "hero-day") expect(luminance(hex), hex).toBeLessThanOrEqual(0.15);
      }
    }
  });
});

/** Tổng (trễ + thời lượng) lớn nhất của một khai báo animation: `name 0.6s ease-out 0.4s both`. */
function animationEnd(body: string): number {
  const m = /animation:\s*[\w-]+\s+([\d.]+m?s)\s+[\w-]+(?:\s+([\d.]+m?s))?/.exec(body)!;
  return seconds(m[1]) + (m[2] ? seconds(m[2]) : 0);
}

describe("noel.css đợt 2", () => {
  const GIFT = '[data-season-slot="gift-grid"]';

  it("TC-488 ô giờ hộp quà: mọi luật chỉ dưới site_fx; nơ đổi ≤ 0.3s; không đổi nền / viền / chữ / cỡ của ô", () => {
    const gift = rules.filter((r) => r.selector.includes(GIFT));
    expect(gift.length).toBeGreaterThan(4);
    for (const rule of gift) {
      for (const part of splitTop(rule.selector)) {
        expect(part.startsWith(FX_PREFIX), part).toBe(true);
        // Chỉ pseudo của ô (hoặc ô chú giải), không phải chính ô
        expect(part, part).toMatch(/::(before|after)$/);
      }
      expect(rule.body, rule.selector).not.toMatch(
        /\b(border|color|font[\w-]*|margin|padding|min-height|outline)\s*:/,
      );
      const transition = /transition:\s*transform\s+([\d.]+m?s)/.exec(rule.body);
      if (transition) expect(seconds(transition[1])).toBeLessThanOrEqual(0.3);
    }
    // Ô Nghỉ, Đã qua, < 1 giờ không có hình
    expect(gift.map((r) => r.selector).join(" ")).not.toMatch(/unavailable|past|too-short/);
    // Đã chọn: nơ nghiêng mở
    const selected = gift.find((r) => r.body.includes("rotate(-10deg)"))!;
    expect(selected.body).toContain("translateY(-3px)");
    expect(selected.selector).toContain('[data-slot-view="selected"]');
  });

  it("TC-489 hoạt cảnh mở quà: chỉ site_fx + [data-gift-play], ≤ 1.2 s, chỉ transform; trạng thái mặc định là trạng thái cuối", () => {
    const play = rules.filter((r) => !r.inMedia && r.selector.includes("[data-gift-play]"));
    expect(play).toHaveLength(2);
    for (const rule of play) {
      expect(rule.selector.startsWith(FX_PREFIX)).toBe(true);
      expect(animationEnd(rule.body)).toBeLessThanOrEqual(1.2);
    }
    expect(Math.max(...play.map((r) => animationEnd(r.body)))).toBeCloseTo(1.0, 5);
    // Keyframes chỉ đổi transform (phiếu giữ opacity 1 từ khung đầu)
    for (const name of ["season-lid-open", "season-ticket-rise"]) {
      const block = new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css)![1];
      expect(block, name).toContain("transform");
      expect(block, name).not.toMatch(/opacity|visibility|display/);
    }
    // Trạng thái cuối nằm ở luật mặc định (không [data-gift-play]): nắp đã nghiêng mở
    const lid = ruleFor(
      '[data-season-deco="gift-lid"]',
      (r) => !r.inMedia && r.body.includes("rotate"),
    )!;
    expect(lid.selector).not.toContain("[data-gift-play]");
    expect(lid.body).toContain("rotate(-24deg)");
    const ticket = ruleFor('[data-season-slot="gift-ticket"]', (r) => r.body.includes("mask"));
    expect(ticket).toBeDefined();
  });

  it("tem thẻ đơn nằm hẳn trong khung thẻ: right:0, top 50%, 24 px, không toạ độ âm", () => {
    const stamp = ruleFor('[data-season-slot="ticket-stamp"]::after');
    expect(stamp.body).toMatch(/width:\s*24px/);
    expect(stamp.body).toMatch(/height:\s*24px/);
    expect(stamp.body).toMatch(/right:\s*0\b/);
    expect(stamp.body).toMatch(/top:\s*50%/);
    expect(stamp.body).toContain("translateY(-50%) rotate(8deg)");
    expect(stamp.body).not.toMatch(/(top|right|left|bottom):\s*-/);
    expect(stamp.body).toContain("ticket-stamp.v1.svg");
  });

  it("vé: mask khuyết bán nguyệt 6px hai mép, không ảnh", () => {
    const ticket = ruleFor('[data-season-slot="ticket-body"]');
    expect(ticket.body).toContain("radial-gradient(circle 6px at 0 50%");
    expect(ticket.body).toContain("radial-gradient(circle 6px at 100% 50%");
    expect(ticket.body).not.toContain("url(");
  });

  it("minh họa đầu trang: chỉ ≥ lg, cao 32 px trong dải đệm phía trên, không toạ độ ngang âm", () => {
    const holly = rules.find(
      (r) => r.inMedia && r.selector.endsWith('[data-season-slot="page-head"]::after'),
    )!;
    expect(holly.media).toContain("min-width: 1024px");
    expect(holly.body).toMatch(/height:\s*32px/);
    expect(holly.body).toContain("bottom: calc(100% + 4px)");
    expect(holly.body).toMatch(/right:\s*0\b/);
    expect(holly.body).toContain("header-holly.v1.svg");
  });

  it("trạng thái rỗng: ẩn SVG gốc, vẽ ảnh cùng khung (không width / height ở luật ảnh)", () => {
    for (const name of ["empty-otter-gift", "empty-gift"]) {
      const rule = ruleFor(`[data-season-slot="${name}"]`, (r) => r.body.includes("url("));
      expect(rule.body).not.toMatch(/\b(width|height)\s*:/);
    }
    const hide = ruleFor("> svg");
    expect(hide.body).toContain("visibility: hidden");
  });

  it("confetti: keyframes có điểm giữa (bung lên rồi rơi)", () => {
    const block = /@keyframes season-confetti\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(block).toMatch(/\b30%/);
  });
});

describe("ảnh trang trí Noel", () => {
  const dir = join(themesDir, "noel");
  const files = readdirSync(dir);

  // Sửa nội dung một SVG thì PHẢI tăng hậu tố vN (đổi tên file + url() trong noel.css): /themes/* cache 1 năm, immutable (T-4).
  it("TC-474 mọi url() trỏ tới file có thật, tên *.vN.svg", () => {
    const urls = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toMatch(/^noel\/[a-z-]+\.v\d+\.svg$/);
      expect(existsSync(join(themesDir, url)), url).toBe(true);
    }
    for (const file of files) {
      expect(file).toMatch(/\.v\d+\.svg$/);
      expect(statSync(join(dir, file)).size).toBeLessThan(100 * 1024);
    }
    expect(files.some((f) => !/\.svg$/.test(f))).toBe(false);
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

  it("TC-477 tổng các mảnh Hero Sáng ≤ 20 KB gzip", () => {
    const total = HERO_DAY.reduce((sum, n) => sum + gz(join(dir, `${n}.v1.svg`)), 0);
    expect(total).toBeLessThanOrEqual(20 * 1024);
  });

  it("TC-478 tổng các mảnh Hero Tối ≤ 20 KB gzip", () => {
    const total = HERO_NIGHT.reduce((sum, n) => sum + gz(join(dir, `${n}.v1.svg`)), 0);
    expect(total).toBeLessThanOrEqual(20 * 1024);
  });

  it("TC-479 mỗi file còn lại ≤ 8 KB gzip", () => {
    for (const file of files) {
      expect(gz(join(dir, file)), file).toBeLessThanOrEqual(8 * 1024);
    }
  });

  it("TC-480 SVG: không text / image / script / foreignObject / font / blur; viewBox đúng; không nền trắng phủ", () => {
    const viewBoxes: Record<string, string> = {
      "hero-tree-day": "0 0 200 240",
      "hero-tree-night": "0 0 200 240",
      "hero-tree-lights": "0 0 200 240",
      "hero-sun": "0 0 64 64",
      "hero-moon": "0 0 64 64",
      "stocking-bough": "0 0 88 64",
      "bough-bell": "0 0 80 60",
      "qr-corner-ribbon": "0 0 48 48",
      "qr-corner-bough": "0 0 48 48",
      "gift-bow": "0 0 28 20",
      "gift-bow-booked": "0 0 28 20",
      "gift-box": "0 0 120 80",
      "gift-lid": "0 0 120 40",
      "ticket-stamp": "0 0 48 48",
      "header-holly": "0 0 120 40",
      "empty-gift": "0 0 160 120",
      "otter-gift": "0 0 200 200",
    };
    for (const [name, viewBox] of Object.entries(viewBoxes)) {
      const file = `${name}.v1.svg`;
      expect(files, file).toContain(file);
      const svg = readFileSync(join(dir, file), "utf8");
      expect(svg, file).toContain(`viewBox="${viewBox}"`);
    }
    for (const file of files) {
      const svg = readFileSync(join(dir, file), "utf8");
      expect(svg, file).not.toMatch(
        /<(text|image|script|foreignObject|style)\b|font-family|feGaussianBlur/i,
      );
      expect(svg, file).not.toMatch(/<rect[^>]*width="100%"[^>]*fill="(#fff(fff)?|white)"/i);
    }
  });

  it("TC-481 thiếu hình Hero thì không có url() nào trỏ tới file thiếu; đủ hình thì cảnh Hero được bật", () => {
    // Hình thật: không url() nào thiếu
    expect(missingUrls(css, files)).toEqual([]);
    // Cảnh Hero chỉ được phép bật khi đủ 5 hình: cả 5 phải có và đều được tham chiếu
    for (const file of HERO_FILES) {
      expect(files, file).toContain(file);
      expect(css, file).toContain(`noel/${file}`);
    }
    // Fixture: thiếu hero-tree-day → công cụ kiểm phải bắt được, và test sẽ fail khi ai đó xoá hình
    const without = files.filter((f) => f !== "hero-tree-day.v1.svg");
    expect(missingUrls(css, without)).toContain("hero-tree-day.v1.svg");
    // Mọi hình đợt 2 được khai báo trong CSS đều phải có file thật (đã kiểm ở missingUrls)
  });

  it("TC-493 pngjs + @types/pngjs ở devDependencies; có jsqr; không sharp", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.devDependencies.pngjs).toBeDefined();
    expect(pkg.devDependencies["@types/pngjs"]).toBeDefined();
    expect(pkg.dependencies.pngjs).toBeUndefined();
    expect(pkg.dependencies.jsqr ?? pkg.devDependencies.jsqr).toBeDefined();
    expect(pkg.dependencies.sharp ?? pkg.devDependencies.sharp).toBeUndefined();
  });
});
