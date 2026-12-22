import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// TC-1637 (tet-theme PR2, ADR-0037): chỉ components/theme/tet/ được import gsap; ghim 3.15.1; không DrawSVG.
const SRC = join(__dirname, "..");
const ROOT = join(SRC, "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

const files = walk(SRC);
const rel = (f: string) => relative(SRC, f).split(sep).join("/");
const importsGsap = (text: string) => /(from|import\()\s*["']gsap(\/[^"']*)?["']/.test(text);

describe("TC-1637 ranh giới import GSAP", () => {
  it("chỉ file trong components/theme/tet/ import gsap", () => {
    const offenders = files
      .filter((f) => importsGsap(readFileSync(f, "utf8")))
      .map(rel)
      .filter((p) => !p.startsWith("components/theme/tet/"));
    expect(offenders).toEqual([]);
  });

  it("có ít nhất một file trong components/theme/tet/ import gsap (bộ dò còn hoạt động)", () => {
    expect(
      files.filter((f) => importsGsap(readFileSync(f, "utf8"))).map(rel).length,
    ).toBeGreaterThan(0);
  });

  it("layout, tầng 0 (season-init) và provider không import gsap", () => {
    for (const p of [
      "app/layout.tsx",
      "lib/season-init.ts",
      "components/theme/season-effects.tsx",
    ]) {
      expect(importsGsap(readFileSync(join(SRC, p), "utf8")), p).toBe(false);
    }
  });

  it("gsap ghim đúng 3.15.1 và không dùng DrawSVG", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies.gsap).toBe("3.15.1");
    expect(files.some((f) => /DrawSVG/i.test(readFileSync(f, "utf8")))).toBe(false);
  });
});
