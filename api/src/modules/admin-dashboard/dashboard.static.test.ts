import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// admin-dashboard TC-098 (phần quét tĩnh), review bảo mật L-2: unit test riêng, không cần DB – chạy
// được cả khi bỏ qua test tích hợp. Mã nguồn module (trừ *.test.ts – test EXPLAIN chạy lại câu đã
// log bằng $queryRawUnsafe, design 10 D-7) chỉ được dùng $queryRaw dạng tagged template +
// Prisma.sql / join / empty: mọi giá trị là tham số bind.

// Bỏ chú thích (dòng và khối) để câu giải thích "KHÔNG Prisma.raw" không làm test đỏ. Đơn giản hoá:
// không phân tích chuỗi – mã nguồn module không có "//" hay "/*" trong chuỗi.
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

// Mọi cách đưa chuỗi thô vào SQL mà không bind tham số
const FORBIDDEN: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "$queryRawUnsafe / $executeRawUnsafe", re: /\$(query|execute)RawUnsafe\b/ },
  { name: "Prisma.raw (gọi hoặc tham chiếu)", re: /\bPrisma\s*(\?\.|\.)\s*raw\b/ },
  { name: 'Prisma["raw"] / Prisma[`raw`]', re: /\bPrisma\s*\[\s*["'`]raw["'`]\s*\]/ },
  { name: "import { raw } / { raw as … }", re: /import\s*(type\s*)?\{[^}]*\braw\b[^}]*\}\s*from/ },
  { name: "const { raw } = Prisma", re: /\{[^}]*\braw\b[^}]*\}\s*=\s*Prisma\b/ },
  { name: "sql-template-tag (thư viện nền của Prisma.sql)", re: /["']sql-template-tag["']/ },
];

const violations = (src: string): string[] => {
  const code = stripComments(src);
  return FORBIDDEN.filter((f) => f.re.test(code)).map((f) => f.name);
};

describe("admin-dashboard TC-098 (quét tĩnh, review L-2): không SQL thô không bind", () => {
  it("bộ quét bắt đúng mẫu cấm và bỏ qua chú thích", () => {
    const bad = [
      "await prisma.$queryRawUnsafe(q);",
      "await prisma.$executeRawUnsafe(q);",
      "Prisma.sql`SELECT ${Prisma.raw(col)}`",
      "const r = Prisma.raw;",
      "Prisma?.raw(x)",
      'Prisma["raw"](x)',
      "Prisma[`raw`](x)",
      'import { raw } from "../../generated/prisma/client";',
      'import { sql, raw as r } from "sql-template-tag";',
      "const { raw } = Prisma;",
    ];
    for (const s of bad) expect(violations(s), s).not.toEqual([]);

    const ok = [
      "// KHÔNG Prisma.raw, KHÔNG $queryRawUnsafe",
      "/* Prisma.raw(x) */",
      "await prisma.$queryRaw<Row[]>`SELECT ${x}`;",
      "Prisma.sql`AND b.court_id IN (${Prisma.join(ids)})`",
      "const rawDecimal = (v: unknown) => v; rawCount(row.raw_total);",
    ];
    for (const s of ok) expect(violations(s), s).toEqual([]);
  });

  it("mọi file mã nguồn của module (trừ *.test.ts) không có mẫu cấm", () => {
    const files = readdirSync(__dirname).filter(
      (f) => f.endsWith(".ts") && !f.endsWith(".test.ts"),
    );
    // routes, controller, service, schema, sql, calc, periods
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      expect(violations(readFileSync(path.join(__dirname, f), "utf8")), f).toEqual([]);
    }
  });
});
