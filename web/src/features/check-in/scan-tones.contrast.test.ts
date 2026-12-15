import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";
import { SCAN_TONE_CLASS, type ScanTone } from "./scan-outcome";

// ui-polish-2 TC-1342 (AC-04.8, BR-09): màu tông kết quả quét dùng bảng màu Tailwind cố định nên giống
// nhau ở mọi tổ hợp Sáng / Tối × mặc định / Noel. Chữ / nền ≥ 4,5:1, biểu tượng và viền ≥ 3:1.

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
const tokens = (selector: string) => {
  const block = new RegExp(`^${selector.replace(".", "\\.")}\\s*\\{([\\s\\S]*?)^\\}`, "m").exec(
    css,
  );
  return Object.fromEntries(
    [...(block?.[1] ?? "").matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\s*;/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
};
const light = tokens(":root");
const dark = { ...light, ...tokens(".dark") };
// Nền thẻ (card) tối của Noel SITE_FX, nền dải đầu phải đạt AA trên cả hai
const NOEL_DARK_CARD = "#0f1e16";

/** Trộn màu `fg` độ đục `alpha` lên nền `bg` (hex). */
function blend(fg: string, alpha: number, bg: string): string {
  const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [parse(fg), parse(bg)];
  return `#${a
    .map((v, i) =>
      Math.round(v * alpha + b[i] * (1 - alpha))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// Hex XẤP XỈ (sRGB) của bảng màu Tailwind v4 (sky / amber / red). Tailwind v4 khai báo gốc bằng oklch
// nên hex chỉ là giá trị làm tròn; tỉ lệ tương phản tính ở đây có thể lệch rất nhỏ so với màu thật.
const TW = {
  "sky-50": "#f0f9ff",
  "sky-100": "#e0f2fe",
  "sky-300": "#7dd3fc",
  "sky-400": "#38bdf8",
  "sky-600": "#0284c7",
  "sky-700": "#0369a1",
  "sky-900": "#0c4a6e",
  "sky-950": "#052f4a",
  "amber-50": "#fffbeb",
  "amber-100": "#fef3c7",
  "amber-300": "#fcd34d",
  "amber-400": "#fbbf24",
  "amber-600": "#d97706",
  "amber-700": "#b45309",
  "amber-900": "#78350f",
  "amber-950": "#451a03",
  "red-50": "#fef2f2",
  "red-100": "#fee2e2",
  "red-300": "#fca5a5",
  "red-400": "#f87171",
  "red-600": "#dc2626",
  "red-700": "#b91c1c",
  "red-800": "#991b1b",
  "red-950": "#450a0a",
} as const;

type Palette = { bg: string; border: string; title: string; icon: string };
const FIXED: Record<
  Exclude<ScanTone, "neutral" | "success">,
  { light: Palette; dark: Palette; alpha: number }
> = {
  info: {
    alpha: 0.6,
    light: { bg: TW["sky-50"], border: TW["sky-600"], title: TW["sky-900"], icon: TW["sky-700"] },
    dark: { bg: TW["sky-950"], border: TW["sky-400"], title: TW["sky-100"], icon: TW["sky-300"] },
  },
  warning: {
    alpha: 0.5,
    light: {
      bg: TW["amber-50"],
      border: TW["amber-600"],
      title: TW["amber-900"],
      icon: TW["amber-700"],
    },
    dark: {
      bg: TW["amber-950"],
      border: TW["amber-400"],
      title: TW["amber-100"],
      icon: TW["amber-300"],
    },
  },
  danger: {
    alpha: 0.5,
    light: { bg: TW["red-50"], border: TW["red-600"], title: TW["red-800"], icon: TW["red-700"] },
    dark: { bg: TW["red-950"], border: TW["red-400"], title: TW["red-100"], icon: TW["red-300"] },
  },
};

describe("SCAN_TONE_CLASS dùng đúng màu đã kiểm", () => {
  it.each(Object.keys(FIXED) as (keyof typeof FIXED)[])("%s: lớp khớp bảng hex", (tone) => {
    const cls = SCAN_TONE_CLASS[tone];
    const name = (hex: string) => Object.entries(TW).find(([, v]) => v === hex)![0];
    const f = FIXED[tone];
    const all = `${cls.banner} ${cls.title} ${cls.icon}`;
    for (const key of ["bg", "border", "title", "icon"] as const) {
      expect(all, `${tone} light ${key}`).toContain(name(f.light[key]));
      expect(all, `${tone} dark ${key}`).toContain(name(f.dark[key]));
    }
    expect(all).not.toMatch(/season|var\(--/);
  });
});

describe("TC-1342 tương phản AA", () => {
  it.each(Object.keys(FIXED) as (keyof typeof FIXED)[])("%s (sáng)", (tone) => {
    const p = FIXED[tone].light;
    expect(contrastRatio(p.title, p.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.icon, p.bg)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(p.border, "#ffffff")).toBeGreaterThanOrEqual(3);
  });

  it.each(Object.keys(FIXED) as (keyof typeof FIXED)[])(
    "%s (tối, nền thẻ thường và Noel)",
    (tone) => {
      const { dark: p, alpha } = FIXED[tone];
      for (const card of [dark["--card"], NOEL_DARK_CARD]) {
        const bg = blend(p.bg, alpha, card);
        expect(contrastRatio(p.title, bg), `${tone} title`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(p.icon, bg), `${tone} icon`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(p.border, bg), `${tone} border`).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it("neutral (muted) và success (secondary / primary) dùng token đã có test AA", () => {
    for (const t of [light, dark]) {
      expect(contrastRatio(t["--foreground"], t["--muted"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t["--muted-foreground"], t["--muted"])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(t["--secondary-foreground"], t["--secondary"])).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(t["--primary"], t["--secondary"])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(t["--primary-foreground"], t["--primary"])).toBeGreaterThanOrEqual(4.5);
    }
  });
});
