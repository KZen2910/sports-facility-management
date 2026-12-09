import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// excel-import TC-A07, TC-J13..J16, TC-N07 (quét tĩnh, không cần DB).

const SRC = path.resolve(__dirname, "..", "..");
const API = path.resolve(SRC, "..");
const ROOT = path.resolve(API, "..");
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const read = (file: string): string => readFileSync(file, "utf8");
const code = (file: string): string => stripComments(read(path.join(__dirname, file)));
const rel = (f: string) => path.relative(SRC, f).replaceAll("\\", "/");

const walk = (dir: string, skip: readonly string[] = ["generated", "node_modules"]): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return skip.includes(name) ? [] : walk(full, skip);
    return /\.tsx?$/.test(full) ? [full] : [];
  });

const nonTest = (files: string[]) =>
  files.filter((f) => !/\.test\.tsx?$/.test(f) && !f.includes(`${path.sep}test${path.sep}`));
const moduleFiles = readdirSync(__dirname).filter(
  (f) => f.endsWith(".ts") && !f.endsWith(".test.ts"),
);

describe("excel-import TC-A07: tiền không đi qua Float", () => {
  it.each(["imports.cells.ts", "imports.plan.ts", "imports.service.ts"])(
    "%s không có parseFloat / Number( / parseInt / Math.round",
    (file) => {
      const src = code(file);
      expect(src).not.toMatch(/parseFloat|parseInt|\bNumber\(|Math\.round|Math\.floor\(.*price/);
    },
  );

  it("giá đi qua Prisma.Decimal", () => {
    expect(code("imports.cells.ts")).toMatch(/new Prisma\.Decimal\(/);
  });
});

describe("excel-import TC-J13: thư viện và hàm nguy hiểm", () => {
  it("chỉ xlsxReader.ts import fflate / saxes; chỉ xlsxWriter.ts import exceljs", () => {
    const files = nonTest(walk(SRC));
    const users = (lib: string) =>
      files
        .filter((f) =>
          new RegExp(`from\\s+["']${lib}["']|require\\(\\s*["']${lib}["']\\s*\\)`).test(read(f)),
        )
        .map(rel);
    expect(users("fflate")).toEqual(["modules/admin-imports/xlsxReader.ts"]);
    expect(users("saxes")).toEqual(["modules/admin-imports/xlsxReader.ts"]);
    expect(users("exceljs")).toEqual(["modules/admin-exports/xlsxWriter.ts"]);
  });

  it("admin-imports không có Unsafe / Prisma.raw / eval / Function / multer / formidable / unzipper / tmp", () => {
    const banned =
      /\$queryRawUnsafe|\$executeRawUnsafe|Prisma\.raw\b|\beval\s*\(|new Function|\bmulter\b|\bformidable\b|\bunzipper\b|["']tmp["']|node:fs|from\s+["']fs["']|os\.tmpdir/;
    for (const f of moduleFiles) expect(code(f), f).not.toMatch(banned);
  });

  it("câu raw dùng mẫu có tham số, không ghép chuỗi", () => {
    const src = code("imports.service.ts");
    const raws = src.match(/\$queryRaw`[^`]*`/g) ?? [];
    expect(raws.length).toBeGreaterThan(0);
    for (const r of raws) expect(r).not.toMatch(/\$\{(?!Prisma\.join)[^}]*\}\s*FROM|\+\s*["']/);
  });
});

describe("excel-import TC-J14: phiên bản ghim, web không dùng thư viện đọc / ghi xlsx", () => {
  const pkg = JSON.parse(read(path.join(API, "package.json"))) as {
    dependencies: Record<string, string>;
  };

  it("fflate 0.8.3, saxes 6.0.0, exceljs 4.4.0 chính xác (không ^ ~)", () => {
    expect(pkg.dependencies["fflate"]).toBe("0.8.3");
    expect(pkg.dependencies["saxes"]).toBe("6.0.0");
    expect(pkg.dependencies["exceljs"]).toBe("4.4.0");
  });

  it("web/src không import exceljs / fflate / saxes", () => {
    const webSrc = path.join(ROOT, "web", "src");
    const bad = walk(webSrc, ["node_modules", ".next"]).filter((f) =>
      /from\s+["'](exceljs|fflate|saxes)["']/.test(read(f)),
    );
    expect(bad).toEqual([]);
  });
});

describe("excel-import TC-J15: route chỉ ADMIN, thứ tự middleware đúng", () => {
  const routes = code("imports.routes.ts");

  it("noStore → requireAuth → requireRole(ADMIN) ở đầu router", () => {
    const first = routes.indexOf("router.use(");
    expect(routes.slice(first, first + 90)).toMatch(
      /router\.use\(noStore,\s*requireAuth,\s*requireRole\(Role\.ADMIN\)\)/,
    );
    expect(routes.indexOf("router.get(")).toBeGreaterThan(first);
    expect(routes.indexOf("router.post(")).toBeGreaterThan(first);
  });

  it("preview: limiter → khoá → validate(params) → readXlsxBody → controller", () => {
    const at = (s: string) => routes.indexOf(s, routes.indexOf('"/venues/:venueId/preview"'));
    const order = [
      "limiter",
      "busyLogged(lock.middleware)",
      'validate(venueParamSchema, "params")',
      "readXlsxBody",
      "createPreviewHandler",
    ].map(at);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order.every((i) => i > 0)).toBe(true);
  });

  it("confirm: demo guard → limiter → validate(confirmSchema) → controller", () => {
    const line = routes.slice(routes.indexOf('router.post("/confirm"'));
    expect(line).toMatch(
      /"\/confirm",\s*demoGuard,\s*limiter,\s*validate\(confirmSchema\),\s*createConfirmHandler/,
    );
  });

  it("confirmSchema là strictObject; controller chỉ đọc previewId từ body; không truyền req.body vào Prisma", () => {
    expect(code("imports.schema.ts")).toMatch(/z\.strictObject\(\{\s*previewId/);
    const controller = code("imports.controller.ts");
    expect(controller).toMatch(/const \{ previewId \} = req\.body as ConfirmInput/);
    for (const f of ["imports.controller.ts", "imports.service.ts"]) {
      expect(code(f)).not.toMatch(/prisma\.[a-zA-Z.]+\([^)]*req\.body/);
    }
    expect(controller.match(/req\.body/g)?.length).toBeLessThanOrEqual(2);
  });
});

describe("excel-import TC-J16: nhập Excel không đổi schema, không migration", () => {
  // Trước đây kiểm `git diff main -- api/prisma` rỗng; điều đó sai trên mọi nhánh sau này có migration
  // riêng (admin-calendar-dnd: booking_moves). Giữ ý đích: không có migration nào của nhập Excel.
  it("không có migration nào mang tên nhập / Excel; schema không có model của nhập Excel", () => {
    const migrations = readdirSync(path.join(ROOT, "api", "prisma", "migrations"));
    expect(migrations.filter((m) => /import|excel/i.test(m))).toEqual([]);
    const schema = read(path.join(ROOT, "api", "prisma", "schema.prisma"));
    expect(schema).not.toMatch(/^model\s+\w*(Import|Excel)\w*\s*\{/im);
  });
});

describe("excel-import TC-N07: ADR-0019 và ADR-0020", () => {
  const adr = (prefix: string) => {
    const dir = path.join(ROOT, "docs", "adr");
    const name = readdirSync(dir).find((f) => f.startsWith(prefix));
    if (!name) throw new Error(`không có ADR ${prefix}`);
    return read(path.join(dir, name));
  };

  it("ADR-0019: điều kiện (3) đã xem lại; câu Hệ quả về bước 21 đã sửa", () => {
    const text = adr("0019");
    expect(text).toContain("Đã xem lại 2026-12-06 → ADR-0020");
    expect(text).not.toContain("Bước 21 dùng cùng thư viện để đọc");
  });

  it("ADR-0020 ở trạng thái Chấp nhận", () => {
    expect(adr("0020")).toMatch(/\*\*Trạng thái:\*\* Chấp nhận/);
  });
});
