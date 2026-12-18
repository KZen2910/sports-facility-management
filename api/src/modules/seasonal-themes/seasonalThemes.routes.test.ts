import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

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
    expect(code).toMatch(
      /isLunarTheme\(findThemeDefinition\(themeId\)\)\s*\?\s*updateLunarThemeSchema\s*:\s*updateSeasonalThemeSchema/,
    );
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
