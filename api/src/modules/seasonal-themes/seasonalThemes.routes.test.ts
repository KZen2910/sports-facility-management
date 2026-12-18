import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { validateThemeBody } from "./seasonal-themes.routes";

// TC-450 (static): thứ tự middleware của router chủ đề theo mùa, đọc thẳng mã nguồn.

const source = readFileSync(join(__dirname, "seasonal-themes.routes.ts"), "utf8");
// Bỏ comment để không khớp nhầm chữ trong lời giải thích
const code = source
  .split("\n")
  .filter((line) => !line.trim().startsWith("//"))
  .join("\n");

describe("TC-450: seasonal-themes.routes.ts", () => {
  it("router admin: noStore → requireAuth → requireRole(ADMIN)", () => {
    expect(code).toMatch(
      /admin\.use\(\s*noStore,\s*requireAuth,\s*requireRole\(Role\.ADMIN\)\s*\)/,
    );
  });

  it("PUT: demoGuard → writeLimiter → validate(params) → validateThemeBody → controller", () => {
    expect(code).toMatch(
      /admin\.put\(\s*"\/:themeId",\s*demoGuard,\s*writeLimiter,\s*validate\(themeIdParamSchema,\s*"params"\),\s*validateThemeBody,\s*controller\.update,?\s*\)/,
    );
  });

  it("validateThemeBody chọn schema âm lịch theo danh mục, còn lại schema ngày cố định", () => {
    expect(code).toMatch(/isLunarTheme\(findThemeDefinition\(params\.themeId\)\)/);
    expect(code).toMatch(/\(lunar \? validateLunarBody : validateFixedBody\)\(req, res, next\)/);
  });

  it("hai middleware validate tạo một lần ở cấp module, không gọi validate(schema) mỗi request", () => {
    expect(code).toMatch(/^const validateLunarBody = validate\(updateLunarThemeSchema\);$/m);
    expect(code).toMatch(/^const validateFixedBody = validate\(updateSeasonalThemeSchema\);$/m);
    const handler = code.slice(code.indexOf("export const validateThemeBody"));
    expect(handler.slice(0, handler.indexOf("};"))).not.toMatch(/validate\(/);
  });

  it("thiếu req.validated.params → 400 (không đoán schema)", () => {
    for (const validated of [undefined, {}]) {
      const next = vi.fn();
      validateThemeBody({ validated, body: {} } as never, {} as never, next);
      expect(next).toHaveBeenCalledTimes(1);
      const error = next.mock.calls[0]?.[0] as {
        statusCode?: number;
        status?: number;
        code?: string;
      };
      expect(error.statusCode ?? error.status).toBe(400);
    }
  });

  it("có params: dùng schema theo loại chủ đề (Tết từ chối start; Noel chấp nhận ngày)", () => {
    const run = (themeId: string, body: unknown) => {
      const next = vi.fn();
      const req = { validated: { params: { themeId } }, body } as never;
      validateThemeBody(req, {} as never, next);
      return next.mock.calls[0]?.[0];
    };
    expect(run("tet", { mode: "AUTO", scope: "SITE", version: 0 })).toBeUndefined();
    expect(
      run("tet", { mode: "AUTO", scope: "SITE", version: 0, start: { month: 1, day: 1 } }),
    ).toBeDefined();
    expect(
      run("noel", {
        mode: "AUTO",
        scope: "SITE",
        version: 0,
        start: { month: 12, day: 1 },
        end: { month: 1, day: 6 },
      }),
    ).toBeUndefined();
    expect(run("noel", { mode: "AUTO", scope: "SITE", version: 0 })).toBeDefined();
  });

  it("router công khai: noStore đầu tiên, không requireAuth / requireRole, không đọc cookie hay header", () => {
    const start = code.indexOf("const publicRouter");
    const end = code.indexOf("const demoGuard");
    const block = code.slice(start, end);
    expect(block).toContain("publicRouter.use(noStore)");
    expect(block).not.toMatch(/requireAuth|requireRole|cookies|req\.headers|req\.get\(/);
  });

  it("cả hai router kết thúc bằng unmatched (404 JSON)", () => {
    expect(code).toContain("publicRouter.use(unmatched)");
    expect(code).toContain("admin.use(unmatched)");
  });
});
