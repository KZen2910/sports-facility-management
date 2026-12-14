import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { dummyVerify, generateCode, hashCode, verifyCode } from "./passwordReset.code";

// forgot-password-otp TC-1029..TC-1033 (BE-3): sinh mã, băm HMAC, so sánh hằng thời gian.

const cryptoSpies = vi.hoisted(() => ({
  randomInt: vi.fn<(min: number, max: number) => number>(),
  timingSafeEqual: vi.fn<(a: Uint8Array, b: Uint8Array) => boolean>(),
  useReal: true,
}));

vi.mock("node:crypto", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:crypto")>();
  return {
    ...real,
    randomInt: (min: number, max: number) =>
      cryptoSpies.useReal ? real.randomInt(min, max) : cryptoSpies.randomInt(min, max),
    timingSafeEqual: (a: Uint8Array, b: Uint8Array) => {
      cryptoSpies.timingSafeEqual(a, b);
      return real.timingSafeEqual(a, b);
    },
  };
});

const realSecret = env.PASSWORD_RESET_SECRET;

afterEach(() => {
  cryptoSpies.useReal = true;
  cryptoSpies.randomInt.mockReset();
  cryptoSpies.timingSafeEqual.mockClear();
  env.PASSWORD_RESET_SECRET = realSecret;
  vi.restoreAllMocks();
});

describe("generateCode", () => {
  it("TC-1029: 10.000 mã đều đúng 6 chữ số", () => {
    for (let i = 0; i < 10_000; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it("TC-1029: randomInt trả 0 → '000000' (giữ số 0 ở đầu)", () => {
    cryptoSpies.useReal = false;
    cryptoSpies.randomInt.mockReturnValue(0);
    expect(generateCode()).toBe("000000");
    cryptoSpies.randomInt.mockReturnValue(48_213);
    expect(generateCode()).toBe("048213");
    expect(cryptoSpies.randomInt).toHaveBeenCalledWith(0, 1_000_000);
  });

  it("TC-1030: không dùng Math.random", () => {
    const spy = vi.spyOn(Math, "random");
    for (let i = 0; i < 1_000; i++) generateCode();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("hashCode", () => {
  it("TC-1031: cùng đầu vào → cùng băm 64 hex; khác userId, khác mã → khác", () => {
    const a = hashCode(1, "123456");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCode(1, "123456")).toBe(a);
    expect(hashCode(2, "123456")).not.toBe(a);
    expect(hashCode(1, "123457")).not.toBe(a);
  });

  it("TC-1031: khác PASSWORD_RESET_SECRET → khác băm (không dò được chỉ từ DB)", () => {
    const before = hashCode(1, "123456");
    env.PASSWORD_RESET_SECRET = randomBytes(32).toString("hex");
    expect(hashCode(1, "123456")).not.toBe(before);
  });

  it("TC-1034: băm không bằng mã và không bằng SHA-256 thường của mã", async () => {
    const { createHash } = await import("node:crypto");
    const hash = hashCode(5, "654321");
    expect(hash).not.toContain("654321");
    expect(hash).not.toBe(createHash("sha256").update("654321").digest("hex"));
    expect(hash).not.toBe(createHash("sha256").update("pwreset:v1:5:654321").digest("hex"));
  });
});

describe("verifyCode", () => {
  it("TC-1032: đúng → true, sai mã / sai userId → false", () => {
    const stored = hashCode(7, "111222");
    expect(verifyCode(7, "111222", stored)).toBe(true);
    expect(verifyCode(7, "111223", stored)).toBe(false);
    expect(verifyCode(8, "111222", stored)).toBe(false);
  });

  it("TC-1032: chuỗi lưu ngắn, rỗng, không phải hex → false, không ném lỗi", () => {
    for (const bad of ["abcd", "", "zz".repeat(32), "0".repeat(63), "0".repeat(70)]) {
      expect(verifyCode(7, "111222", bad)).toBe(false);
    }
  });
});

describe("dummyVerify", () => {
  it("TC-1033: không ném lỗi và có gọi timingSafeEqual (cùng chi phí nhánh thật)", () => {
    expect(() => dummyVerify("123456")).not.toThrow();
    expect(cryptoSpies.timingSafeEqual).toHaveBeenCalledTimes(1);
  });
});
