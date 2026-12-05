import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { EXPORT_LIMIT, EXPORT_USER_LIMIT, exportRateKey } from "./exports.rateLimit";

// excel-export TC-D05..D07 (unit): limiter 10 / 15 phút / tài khoản.

const req = (id: number | undefined, ip: string) =>
  ({ user: id === undefined ? undefined : { id }, ip, headers: {} }) as unknown as Request;

describe("excel-export TC-D05: khoá đếm theo tài khoản, không theo IP", () => {
  it("cùng IP khác tài khoản → khoá khác; cùng tài khoản khác IP → cùng khoá", () => {
    expect(exportRateKey(req(5, "1.1.1.1"))).toBe("excel-export:user:5");
    expect(exportRateKey(req(6, "1.1.1.1"))).toBe("excel-export:user:6");
    expect(exportRateKey(req(5, "2.2.2.2"))).toBe("excel-export:user:5");
  });
});

describe("excel-export TC-D06/D07: hạn mức và thông báo", () => {
  it("production 10; E2E_RELAX_RATE_LIMIT nới ×50; NODE_ENV=test 1000", () => {
    expect(EXPORT_USER_LIMIT).toBe(10);
    expect(relaxedLimit(EXPORT_USER_LIMIT, false)).toBe(10);
    expect(relaxedLimit(EXPORT_USER_LIMIT, true)).toBe(500);
    expect(EXPORT_LIMIT.limit).toBe(1000); // vitest chạy với NODE_ENV=test
    expect(EXPORT_LIMIT.windowMs).toBe(15 * 60_000);
  });

  it("câu thông báo", () => {
    expect(EXPORT_LIMIT.message).toBe("Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút");
  });
});
