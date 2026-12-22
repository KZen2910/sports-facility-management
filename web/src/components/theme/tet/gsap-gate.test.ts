import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fxAllowed, fxPath, type GateEnv } from "./gsap-gate";

const SRC = resolve(__dirname, "../../..");
const OK: GateEnv = {
  season: "tet",
  scope: "site_fx",
  pathname: "/",
  reducedMotion: false,
  visible: true,
  loaded: true,
};

describe("TC-1595 cổng GSAP: từng điều kiện", () => {
  it("đủ điều kiện thì mở", () => {
    expect(fxAllowed(OK)).toBe(true);
  });
  it.each<[string, Partial<GateEnv>]>([
    ["ngoài mùa Tết", { season: "noel" }],
    ["không có mùa", { season: null }],
    ["mức SITE", { scope: "site" }],
    ["mức TOGGLE", { scope: "toggle" }],
    ["giảm chuyển động", { reducedMotion: true }],
    ["tab ẩn", { visible: false }],
    ["chưa load", { loaded: false }],
    ["đường dẫn không có hình động", { pathname: "/account" }],
  ])("đóng khi %s", (_name, patch) => {
    expect(fxAllowed({ ...OK, ...patch })).toBe(false);
  });
  it.each(["/", "/venues", "/venues/san-a", "/booking/new"])("đường dẫn %s được phép", (p) => {
    expect(fxPath(p)).toBe(true);
  });
  it.each(["/venues/san-a/extra", "/admin", "/login", "/booking"])("đường dẫn %s bị chặn", (p) => {
    expect(fxPath(p)).toBe(false);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

describe("TC-1595 ranh giới import gsap", () => {
  const files = walk(SRC);
  const importsGsap = (file: string) =>
    /from\s+"gsap(\/[^"]*)?"|import\("gsap(\/[^"]*)?"\)/.test(readFileSync(file, "utf8"));

  it("chỉ components/theme/tet/ import gsap", () => {
    const offenders = files
      .filter(importsGsap)
      .filter((f) => !f.replace(/\\/g, "/").includes("/components/theme/tet/"));
    expect(offenders).toEqual([]);
  });
  it("cổng và pháo hoa không import gsap (JS ban đầu không chứa GreenSock)", () => {
    for (const name of ["gsap-gate.ts", "fireworks.ts", "mount.ts", "inline-svg.ts"]) {
      expect(importsGsap(join(__dirname, name)), name).toBe(false);
    }
  });
  it("TC-1642 chuyển cảnh theo bản duyệt: bánh vào nồi, lửa bùng back.out, bánh rơi bounce.out; mọi mốc kết thúc ≤ 1 s", () => {
    const fx = readFileSync(join(__dirname, "fx.ts"), "utf8");
    const swap = [...fx.matchAll(/export function swapScene[\s\S]*?(?=\n\/\*\*)/g)][0][0];
    expect(swap).toMatch(/-banh/);
    expect(swap).toMatch(/back\.out/);
    expect(swap).toMatch(/bounce\.out/);
    expect(swap).toMatch(/\.lua-nhom/);
    // mốc bắt đầu + thời lượng của từng tween: tdi = start, duration => end <= 1
    const ends = [...swap.matchAll(/duration:\s*([\d.]+)[\s\S]*?,\s*([\d.]+),?\s*\)/g)].map(
      (m) => parseFloat(m[1]) + parseFloat(m[2]),
    );
    for (const end of ends) expect(end).toBeLessThanOrEqual(1);
  });
  it("chuyển cảnh mờ chéo ≤ 1 s; ScrollTrigger chỉ nạp bằng import() động trong parallax", () => {
    const fx = readFileSync(join(__dirname, "fx.ts"), "utf8");
    const durations =
      [...fx.matchAll(/swapScene[\s\S]*?(?=export)/g)][0][0].match(/duration:\s*([\d.]+)/g) ?? [];
    for (const d of durations) expect(parseFloat(d.split(":")[1])).toBeLessThanOrEqual(1);
    expect(fx).not.toMatch(/^import .*ScrollTrigger/m);
    expect(fx).toMatch(/await import\("gsap\/ScrollTrigger"\)/);
  });
  it("chặn chunk: quá 1,5 s chưa có GSAP thì câu đối hiện sẵn (gỡ data-write)", () => {
    const mount = readFileSync(join(__dirname, "mount.ts"), "utf8");
    expect(mount).toMatch(/loadFxWithin\(1500\)/);
    expect(mount).toMatch(/removeAttribute\("data-write"\)/);
  });
});
