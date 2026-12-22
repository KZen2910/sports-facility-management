import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPORT_BATCH,
  EXPORT_MESSAGES,
  EXPORT_TIMEOUT_MS,
  MAX_EXPORT_DAYS,
  MAX_EXPORT_ROWS,
} from "./exports.schema";

// excel-export TC-C13, TC-C14, TC-I03, TC-J07, TC-K09 (quét tĩnh, không cần DB).

const SRC = path.resolve(__dirname, "..", "..");
const API = path.resolve(SRC, "..");
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "generated" ? [] : walk(full);
    return full.endsWith(".ts") ? [full] : [];
  });

const moduleSources = readdirSync(__dirname)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => ({ file: f, code: stripComments(readFileSync(path.join(__dirname, f), "utf8")) }));

describe("TC-C13: chỉ một file import exceljs", () => {
  it("xlsxWriter.ts", () => {
    const users = walk(SRC)
      .filter((f) => !f.endsWith(".test.ts"))
      .filter((f) =>
        /from\s+["']exceljs["']|require\(\s*["']exceljs["']\s*\)/.test(readFileSync(f, "utf8")),
      )
      .map((f) => path.relative(SRC, f).replaceAll("\\", "/"));
    expect(users).toEqual(["modules/admin-exports/xlsxWriter.ts"]);
  });
});

describe("ADR-0019 (xem lại 2026-12-08): exceljs chỉ để ghi, không đụng unzipper", () => {
  const sources = walk(SRC)
    .filter((f) => !f.endsWith(".test.ts"))
    .map((f) => ({
      file: path.relative(SRC, f).replaceAll("\\", "/"),
      code: stripComments(readFileSync(f, "utf8")),
    }));

  it("không file nào trong api/src import unzipper", () => {
    const users = sources.filter((s) => /["']unzipper["']/.test(s.code)).map((s) => s.file);
    expect(users).toEqual([]);
  });

  it("chỉ xlsxWriter.ts import exceljs", () => {
    const users = sources
      .filter((s) => /from\s+["']exceljs["']|require\(\s*["']exceljs["']\s*\)/.test(s.code))
      .map((s) => s.file);
    expect(users).toEqual(["modules/admin-exports/xlsxWriter.ts"]);
  });

  it("không có lời gọi đọc của exceljs (xlsx.read, xlsx.load, readFile, WorkbookReader)", () => {
    const reading = /\bxlsx\s*\.\s*(read|load|readFile)\b|\breadFile\b|\bWorkbookReader\b/;
    const bad = sources.filter((s) => reading.test(s.code)).map((s) => s.file);
    expect(bad).toEqual([]);
  });
});

describe("TC-C14: ghim phiên bản exceljs, override uuid", () => {
  const pkg = JSON.parse(readFileSync(path.join(API, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
    overrides: Record<string, unknown>;
  };

  it("exceljs 4.4.0 chính xác (không ^ ~) và override uuid 11.1.1 và unzipper 0.12.5 (vá Zip Slip)", () => {
    expect(pkg.dependencies["exceljs"]).toBe("4.4.0");
    expect(pkg.overrides["exceljs"]).toEqual({ uuid: "11.1.1", unzipper: "0.12.5" });
  });

  it("lock trỏ uuid 11.1.1 cho exceljs", () => {
    const lock = JSON.parse(readFileSync(path.join(API, "package-lock.json"), "utf8")) as {
      packages: Record<string, { version?: string }>;
    };
    expect(lock.packages["node_modules/exceljs"]?.version).toBe("4.4.0");
    const uuids = Object.entries(lock.packages)
      .filter(([k]) => k.endsWith("node_modules/uuid"))
      .map(([k, v]) => `${k}@${v.version}`);
    expect(uuids.length).toBeGreaterThan(0);
    expect(uuids.every((u) => u.endsWith("@11.1.1"))).toBe(true);
  });

  it("lock: mọi unzipper >= 0.12.5 và mysql2 >= 3.25.0 (override vá lỗ hổng)", () => {
    const lock = JSON.parse(readFileSync(path.join(API, "package-lock.json"), "utf8")) as {
      packages: Record<string, { version?: string }>;
    };
    const cmp = (a: string, b: string): number => {
      const pa = a.split(".").map(Number);
      const pb = b.split(".").map(Number);
      for (let i = 0; i < 3; i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d !== 0) return d;
      }
      return 0;
    };
    const versionsOf = (name: string): string[] =>
      Object.entries(lock.packages)
        .filter(([k]) => k === `node_modules/${name}` || k.endsWith(`/node_modules/${name}`))
        .map(([, v]) => v.version ?? "0.0.0");
    const unzippers = versionsOf("unzipper");
    const mysql2s = versionsOf("mysql2");
    expect(unzippers.length).toBeGreaterThan(0);
    expect(mysql2s.length).toBeGreaterThan(0);
    expect(unzippers.every((v) => cmp(v, "0.12.5") >= 0)).toBe(true);
    expect(mysql2s.every((v) => cmp(v, "3.25.0") >= 0)).toBe(true);
  });
});

describe("TC-I03: hằng số giới hạn", () => {
  it("giá trị và câu 422 lấy từ hằng số", () => {
    expect(MAX_EXPORT_ROWS).toBe(50_000);
    expect(MAX_EXPORT_DAYS).toBe(92);
    expect(EXPORT_BATCH).toBe(1_000);
    expect(EXPORT_TIMEOUT_MS).toBe(60_000);
    expect(EXPORT_MESSAGES.tooLarge).toContain("50.000");
  });
});

describe("TC-J07: bảo mật mã nguồn module", () => {
  it("không SQL thô không bind, không console.log", () => {
    for (const { file, code } of moduleSources) {
      expect(code, file).not.toMatch(/\$(query|execute)RawUnsafe\b/);
      expect(code, file).not.toMatch(/\bPrisma\s*(\?\.|\.)\s*raw\b/);
      expect(code, file).not.toMatch(/\bconsole\./);
    }
  });

  it("router: noStore → requireAuth → requireRole(ADMIN) → limiter → khoá → validate → controller", () => {
    const routes = stripComments(readFileSync(path.join(__dirname, "exports.routes.ts"), "utf8"));
    const order = [
      "router.use(noStore, requireAuth, requireRole(Role.ADMIN))",
      "limiter,",
      "lock.middleware,",
      'validate(exportQuerySchema, "query")',
      "createBookingsHandler(",
    ].map((s) => routes.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("controller không log q, họ tên, email", () => {
    const controller = moduleSources.find((m) => m.file === "exports.controller.ts")?.code ?? "";
    expect(controller).toContain("hasQ: query.q !== undefined");
    expect(controller).not.toMatch(/\bq:\s*query\.q/);
    expect(controller).not.toMatch(/\.message\b/);
  });
});

describe("TC-K09: bản 50.000 đơn chỉ chạy khi có RUN_EXPORT_LOAD", () => {
  it("script test:export-load tồn tại; test hiệu năng dùng describe.runIf", () => {
    const pkg = JSON.parse(readFileSync(path.join(API, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["test:export-load"]).toBe("node scripts/export-load.mjs");
    const script = readFileSync(path.join(API, "scripts", "export-load.mjs"), "utf8");
    expect(script).toContain("RUN_EXPORT_LOAD");
    expect(script).toContain("--expose-gc");
    const perf = readFileSync(path.join(__dirname, "exports.perf.int.test.ts"), "utf8");
    expect(perf).toMatch(/describe\.runIf\(\s*LOAD\s*\)/);
  });
});
