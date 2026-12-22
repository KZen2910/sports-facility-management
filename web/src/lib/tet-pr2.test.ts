import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

const SRC = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");

describe("TC-1657 tương phản màu Hero và pill Tết", () => {
  it.each([
    ["h1 Hero Sáng", "#8E0E1C", "#FDEDEA", 4.5],
    ["mô tả Hero Sáng", "#1A1210", "#FDEDEA", 4.5],
    ["chữ Hero Tối", "#F3F1E7", "#14123A", 4.5],
    ["chữ Hero Tối ở đáy", "#F3F1E7", "#5C1630", 4.5],
    ["pill Mừng Xuân", "#1A1210", "#F5C518", 4.5],
  ])("%s đạt AA", (_n, fg, bg, min) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
  it("vàng mai và đào không dùng làm chữ trên nền sáng (không đạt 4,5)", () => {
    expect(contrastRatio("#F2B705", "#FFFFFF")).toBeLessThan(4.5);
    expect(contrastRatio("#E8899A", "#FFFFFF")).toBeLessThan(4.5);
  });
});

/** Mọi module nội bộ mà `entry` kéo vào qua import tĩnh (bỏ import() động và import type). */
function staticGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const external = new Set<string>();
  const visit = (rel: string) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const source = read(rel);
    for (const m of source.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gm)) {
      const spec = m[1];
      const base = spec.startsWith("@/")
        ? spec.slice(2)
        : spec.startsWith(".")
          ? join(dirname(rel), spec).replace(/\\/g, "/")
          : null;
      if (!base) {
        external.add(spec);
        continue;
      }
      const hit = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((c) => {
        try {
          readFileSync(join(SRC, c));
          return true;
        } catch {
          return false;
        }
      });
      if (hit) visit(hit);
    }
  };
  visit(entry);
  return new Set([...seen, ...external]);
}

describe("TC-1578 JS Tết không vào tầng 0 / JS ban đầu", () => {
  it.each([
    "components/theme/season-effects.tsx",
    "components/theme/season-inline.tsx",
    "features/chat-widget/mascot/otter/otter-badge.tsx",
    "features/chat-widget/mascot/otter/otter-flat.tsx",
  ])("%s không import tĩnh chunk dựng hình, gsap hay zod", (entry) => {
    const graph = [...staticGraph(entry)];
    expect(graph.filter((m) => m.includes("theme/tet/") || m.includes("inline-svg"))).toEqual([]);
    expect(graph.filter((m) => m === "gsap" || m.startsWith("gsap/") || m === "zod")).toEqual([]);
  });

  it("SeasonInline chỉ nạp chunk dựng hình bằng import() động", () => {
    const source = read("components/theme/season-inline.tsx");
    expect(source).toMatch(/import\("\.\/tet\/mount"\)/);
    expect(source).not.toMatch(/^import .*tet\/mount/m);
  });

  it("file client SeasonInline nhỏ (JS Tết trong JS ban đầu ≤ 5 KB gzip)", () => {
    const size =
      gzipSync(read("components/theme/season-inline.tsx")).length +
      gzipSync(read("components/theme/season-inline.css")).length;
    expect(size).toBeLessThan(5 * 1024);
  });
});
