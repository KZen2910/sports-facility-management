import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// admin-analytics TC-1138 (quét tĩnh, design 2.14): không SQL thô không bind, không CONVERT_TZ, không DATE()
// bọc cột ở mệnh đề WHERE, A1–A5 và E1–E6 không có limiter riêng, A6 dùng chung limiter / khoá của
// admin-exports. Không cần DB.

const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

const FORBIDDEN: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "$queryRawUnsafe / $executeRawUnsafe", re: /\$(query|execute)RawUnsafe\b/ },
  { name: "Prisma.raw (gọi hoặc tham chiếu)", re: /\bPrisma\s*(\?\.|\.)\s*raw\b/ },
  { name: 'Prisma["raw"]', re: /\bPrisma\s*\[\s*["'`]raw["'`]\s*\]/ },
  { name: "import { raw }", re: /import\s*(type\s*)?\{[^}]*\braw\b[^}]*\}\s*from/ },
  { name: "const { raw } = Prisma", re: /\{[^}]*\braw\b[^}]*\}\s*=\s*Prisma\b/ },
  { name: "sql-template-tag", re: /["']sql-template-tag["']/ },
  { name: "CONVERT_TZ", re: /CONVERT_TZ/i },
];

// Từ mỗi WHERE tới SELECT / GROUP BY / ORDER BY / hết chuỗi mẫu kế tiếp: không được có DATE( bọc cột
const dateInWhere = (code: string): boolean => {
  for (const m of code.matchAll(/\bWHERE\b/g)) {
    const rest = code.slice((m.index ?? 0) + 5);
    const end = rest.search(/\bSELECT\b|\bGROUP BY\b|\bORDER BY\b|`/);
    const clause = end === -1 ? rest : rest.slice(0, end);
    if (/\bDATE\s*\(/i.test(clause)) return true;
  }
  return false;
};

const violations = (src: string): string[] => {
  const code = stripComments(src);
  const found = FORBIDDEN.filter((f) => f.re.test(code)).map((f) => f.name);
  if (dateInWhere(code)) found.push("DATE() trong WHERE");
  return found;
};

const MODULES = [
  path.join(__dirname),
  path.join(__dirname, "..", "admin-expenses"),
  path.join(__dirname, "..", "admin-dashboard"),
];
const sources = (dir: string) =>
  readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("TC-1138: bộ quét", () => {
  it("bắt đúng mẫu cấm, bỏ qua chú thích", () => {
    const bad = [
      "await prisma.$queryRawUnsafe(q);",
      "Prisma.sql`SELECT ${Prisma.raw(col)}`",
      "const { raw } = Prisma;",
      "SELECT CONVERT_TZ(b.start_at, '+00:00', '+07:00')",
      "Prisma.sql`SELECT 1 FROM bookings b WHERE DATE(b.start_at) = ${d}`",
    ];
    for (const s of bad) expect(violations(s), s).not.toEqual([]);
    const ok = [
      "// KHÔNG Prisma.raw, KHÔNG CONVERT_TZ, không DATE(b.start_at) trong WHERE",
      "SELECT DATE(b.start_at + INTERVAL 7 HOUR) AS d FROM bookings b WHERE b.start_at >= ${x}",
      "WHERE b.start_at >= ${a} GROUP BY b.user_id, DATE(b.start_at)",
    ];
    for (const s of ok) expect(violations(s), s).toEqual([]);
  });

  it.each(MODULES)("mọi file mã nguồn của %s", (dir) => {
    const files = sources(dir);
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files)
      expect(violations(readFileSync(path.join(dir, f), "utf8")), f).toEqual([]);
  });
});

describe("TC-1138: giới hạn tốc độ và khoá", () => {
  const analyticsRoutes = stripComments(
    readFileSync(path.join(__dirname, "analytics.routes.ts"), "utf8"),
  );
  const expenseRoutes = stripComments(
    readFileSync(path.join(__dirname, "..", "admin-expenses", "expenses.routes.ts"), "utf8"),
  );

  it("A6 dùng CÙNG instance exportLimiter và exportLock của admin-exports", () => {
    expect(analyticsRoutes).toMatch(
      /import \{ exportLimiter as defaultLimiter \} from "\.\.\/admin-exports\/exports\.rateLimit"/,
    );
    expect(analyticsRoutes).toMatch(
      /import \{ type ExportLock, exportLock as defaultLock \} from "\.\.\/admin-exports\/exports\.lock"/,
    );
    expect(analyticsRoutes).toMatch(/"\/export",\s*limiter,\s*lock\.middleware,/);
    expect(analyticsRoutes).not.toMatch(/createExportLimiter|createExportLock|createRateLimiter/);
  });

  it("A1–A5 và E1–E6 không có limiter riêng", () => {
    for (const path of ["summary", "timeseries", "breakdown", "occupancy", "customers"]) {
      const line = analyticsRoutes.split("\n").find((l) => l.includes(`"/${path}"`)) ?? "";
      expect(line, path).not.toMatch(/limiter|Limiter|lock/);
    }
    expect(expenseRoutes).not.toMatch(/limiter|Limiter|createRateLimiter|lock\b/);
  });

  it("route ghi chi phí có demoGuard trước validate; quyền trước mọi route", () => {
    for (const m of expenseRoutes.matchAll(
      /router\.(post|put|delete)\(\s*"([^"]+)",\s*([\s\S]*?)\);/g,
    )) {
      const args = m[3] ?? "";
      expect(args.indexOf("demoGuard"), `${m[1]} ${m[2]}`).toBeGreaterThanOrEqual(0);
      expect(args.indexOf("demoGuard")).toBeLessThan(args.indexOf("validate"));
    }
    expect(expenseRoutes).toMatch(
      /router\.use\(noStore, requireAuth, requireRole\(Role\.ADMIN\)\)/,
    );
    expect(analyticsRoutes).toMatch(
      /router\.use\(noStore, requireAuth, requireRole\(Role\.ADMIN\)\)/,
    );
    // /no-expense khai báo trước /:id
    expect(expenseRoutes.indexOf('"/no-expense"')).toBeLessThan(expenseRoutes.indexOf('"/:id"'));
  });
});
