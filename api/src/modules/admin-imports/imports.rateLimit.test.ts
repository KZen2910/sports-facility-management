import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { IMPORT_LIMITS } from "./imports.messages";
import { IMPORT_LIMIT, importRateKey } from "./imports.rateLimit";

// excel-import TC-E10 (unit): 20 lần / 15 phút / tài khoản.

const req = (id: number | undefined, ip: string) =>
  ({ user: id === undefined ? undefined : { id }, ip, headers: {} }) as unknown as Request;

describe("excel-import TC-E10", () => {
  it("khoá theo tài khoản, không theo IP", () => {
    expect(importRateKey(req(5, "1.1.1.1"))).toBe("excel-import:user:5");
    expect(importRateKey(req(5, "2.2.2.2"))).toBe("excel-import:user:5");
    expect(importRateKey(req(6, "1.1.1.1"))).toBe("excel-import:user:6");
  });

  it("hạn mức: production 20, E2E ×50, NODE_ENV=test 1000; cửa sổ 15 phút", () => {
    expect(IMPORT_LIMITS.userLimit).toBe(20);
    expect(relaxedLimit(IMPORT_LIMITS.userLimit, false)).toBe(20);
    expect(relaxedLimit(IMPORT_LIMITS.userLimit, true)).toBe(1000);
    expect(IMPORT_LIMIT.limit).toBe(1000);
    expect(IMPORT_LIMIT.windowMs).toBe(15 * 60_000);
  });

  it("thông báo", () => {
    expect(IMPORT_LIMIT.message).toBe("Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút");
  });
});
