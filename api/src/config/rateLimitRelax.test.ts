import { describe, expect, it } from "vitest";
import { databaseNameOf, isE2eDatabaseUrl } from "./databaseName";
import { E2E_RATE_LIMIT_FACTOR, relaxedLimit } from "./rateLimitRelax";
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

describe("databaseNameOf / isE2eDatabaseUrl", () => {
  it("tách tên database, nhận diện hậu tố _e2e", () => {
    expect(databaseNameOf("mysql://u:p@h:3306/sfm_e2e")).toBe("sfm_e2e");
    expect(isE2eDatabaseUrl("mysql://u:p@h:3306/sfm_e2e")).toBe(true);
    expect(isE2eDatabaseUrl("mysql://u:p@h:3306/sfm")).toBe(false);
    expect(isE2eDatabaseUrl("không phải url")).toBe(false);
    expect(isE2eDatabaseUrl(undefined)).toBe(false);
  });
});
