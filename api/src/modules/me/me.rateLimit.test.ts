import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { PASSWORD_LIMIT, PASSWORD_USER_LIMIT, passwordRateKey } from "./me.rateLimit";

// my-account TC-074: cấu hình passwordLimiter (giá trị thật 5 / 15 phút; NODE_ENV=test → 1000)
describe("passwordLimiter – cấu hình", () => {
  it("5 lần / 15 phút ở cấu hình thật, 1000 khi test, câu báo đúng", () => {
    expect(PASSWORD_USER_LIMIT).toBe(5);
    expect(PASSWORD_LIMIT.windowMs).toBe(15 * 60_000);
    expect(PASSWORD_LIMIT.limit).toBe(1000);
    expect(PASSWORD_LIMIT.message).toBe("Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút");
  });

  it("khoá đếm theo tài khoản, tiền tố pwd:", () => {
    const req = {
      user: { id: 7, role: Role.CUSTOMER, tokenVersion: 0 },
      ip: "203.0.113.1",
      headers: {},
    };
    expect(passwordRateKey(req as unknown as Request)).toBe("pwd:user:7");
  });
});
