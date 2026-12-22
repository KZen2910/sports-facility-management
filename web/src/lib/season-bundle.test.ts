import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Bundle chung (review seasonal-themes M1): các file nằm trong bundle của MỌI trang (layout gắn
// SeasonEffects / SeasonPreviewBar, auth/hooks dùng ở nhiều trang) không được kéo zod (~31 KB gzip),
// trực tiếp hay gián tiếp. Đi theo đồ thị import tĩnh (bỏ qua import() động và import type).

const SRC = resolve(__dirname, "..");

function resolveModule(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? join(SRC, spec.slice(2))
    : spec.startsWith(".")
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (existsSync(candidate) && /\.tsx?$/.test(candidate)) return candidate;
  }
  return null;
}

/** Mọi module bên ngoài (không phải file trong src/) mà `entry` kéo vào qua import tĩnh. */
function externalImports(entry: string): Set<string> {
  const seen = new Set<string>();
  const external = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(
      /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gm,
    )) {
      const next = resolveModule(file, match[1]);
      if (next) visit(next);
      else external.add(match[1]);
    }
    for (const match of source.matchAll(/^import\s+"([^"]+)"/gm)) external.add(match[1]);
  };
  visit(join(SRC, entry));
  return external;
}

describe("TC-1548: bundle chung không kéo zod (chủ đề theo mùa)", () => {
  it.each([
    "components/theme/season-runtime.ts",
    "components/theme/season-effects.tsx",
    "components/theme/season-preview-bar.tsx",
    "features/auth/hooks.ts",
    "lib/season-keys.ts",
    "lib/season-init.ts",
    "lib/seasonal-theme.ts",
    "lib/tet-calendar.ts",
  ])("%s không import zod trực tiếp / gián tiếp", (entry) => {
    expect(
      [...externalImports(entry)].filter((name) => name === "zod" || name.startsWith("zod/")),
    ).toEqual([]);
  });

  it("kiểm chứng bộ dò: màn hình cài đặt (schema form) thì có zod", () => {
    expect(externalImports("features/seasonal-themes/schema.ts").has("zod")).toBe(true);
  });
});
