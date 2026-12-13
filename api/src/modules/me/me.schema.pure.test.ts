import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// me.schema.ts được test parity của web nạp trực tiếp (web/src/lib/validation/account.parity.test.ts),
// nơi KHÔNG có DATABASE_URL / JWT_SECRET. Chặn tái phát: không file nào trong cây import tương đối của
// schema được kéo prisma client, env, hub hay sessions.ts (dùng sessionId.ts).
// generated/prisma/client thì được (không đọc env; booking.schema đã kéo qua pricing.calc).

const ENTRY = resolve(__dirname, "me.schema.ts");
const FORBIDDEN = [
  /lib[\\/]prisma$/,
  /config[\\/]env$/,
  /realtime[\\/]hub$/,
  /sessions[\\/]sessions$/,
];

const resolveFile = (from: string, spec: string): string | null => {
  const base = resolve(dirname(from), spec);
  for (const c of [`${base}.ts`, resolve(base, "index.ts")]) if (existsSync(c)) return c;
  return null;
};

const collect = (entry: string): { files: Set<string>; specs: string[] } => {
  const files = new Set<string>();
  const specs: string[] = [];
  const walk = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    const src = readFileSync(file, "utf8").replace(/^\s*import type .*$/gm, "");
    for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']*)["']/g)) {
      const spec = m[1] as string;
      specs.push(resolve(dirname(file), spec));
      const next = resolveFile(file, spec);
      if (next) walk(next);
    }
  };
  walk(entry);
  return { files, specs };
};

describe("me.schema.ts là module thuần", () => {
  it("không kéo prisma client, env, hub hay sessions.ts qua import", () => {
    const { files, specs } = collect(ENTRY);
    expect(files.size).toBeGreaterThan(3);
    const bad = specs.filter((s) => FORBIDDEN.some((re) => re.test(s)));
    expect(bad).toEqual([]);
  });
});
