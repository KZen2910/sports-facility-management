import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { databaseNameOf, isE2eDatabaseUrl } from "./databaseName";
import { E2E_RATE_LIMIT_FACTOR, relaxedLimit } from "./rateLimitRelax";
import { IMPORT_LIMITS } from "../modules/admin-imports/imports.messages";
import { EXPORT_USER_LIMIT } from "../modules/admin-exports/exports.rateLimit";
import { GLOBAL_USER_LIMIT, INTERNAL_RENDER_LIMIT } from "../middlewares/rateLimit";

describe("relaxedLimit", () => {
  it("tắt → giữ nguyên hạn mức", () => {
    expect(relaxedLimit(300, false)).toBe(300);
  });

  it("bật → nhân hệ số E2E_RATE_LIMIT_FACTOR", () => {
    expect(relaxedLimit(300, true)).toBe(300 * E2E_RATE_LIMIT_FACTOR);
    expect(relaxedLimit(GLOBAL_USER_LIMIT, true)).toBeGreaterThan(GLOBAL_USER_LIMIT);
    expect(relaxedLimit(INTERNAL_RENDER_LIMIT, true)).toBe(INTERNAL_RENDER_LIMIT * 50);
  });

  it("mặc định theo env của tiến trình test (E2E_RELAX_RATE_LIMIT không đặt → giữ nguyên)", () => {
    expect(relaxedLimit(300)).toBe(300);
  });
});

describe("excel-import TC-J18: limiter nhập Excel được nới, limiter bảo mật thì không", () => {
  it("nhập Excel 20 → 1000 khi E2E, xuất Excel vẫn 10 → 500", () => {
    expect(relaxedLimit(IMPORT_LIMITS.userLimit, true)).toBe(20 * E2E_RATE_LIMIT_FACTOR);
    expect(relaxedLimit(EXPORT_USER_LIMIT, true)).toBe(10 * E2E_RATE_LIMIT_FACTOR);
  });

  it("chú thích của rateLimitRelax.ts nêu nhập Excel; limiter đăng nhập / đăng ký không dùng relaxedLimit", () => {
    const dir = path.resolve(__dirname, "..");
    expect(readFileSync(path.join(__dirname, "rateLimitRelax.ts"), "utf8")).toContain("nhập Excel");
    for (const f of ["modules/auth/auth.rateLimit.ts"]) {
      const file = path.join(dir, f);
      if (existsSync(file)) expect(readFileSync(file, "utf8")).not.toContain("relaxedLimit");
    }
  });
});

describe("databaseNameOf / isE2eDatabaseUrl", () => {
  it("tách tên database, nhận diện hậu tố _e2e", () => {
    expect(databaseNameOf("mysql://u:p@h:3306/sfm_e2e")).toBe("sfm_e2e");
    expect(isE2eDatabaseUrl("mysql://u:p@h:3306/sfm_e2e")).toBe(true);
    expect(isE2eDatabaseUrl("mysql://u:p@h:3306/sfm")).toBe(false);
    expect(isE2eDatabaseUrl("không phải url")).toBe(false);
    expect(isE2eDatabaseUrl(undefined)).toBe(false);
  });
});
