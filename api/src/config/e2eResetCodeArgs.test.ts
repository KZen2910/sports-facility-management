import { describe, expect, it } from "vitest";
import { DEFAULT_EXPIRES_IN_SECONDS, parseResetCodeArgs } from "./e2eResetCodeArgs";

const E2E = "mysql://u:p@localhost:3306/sports_facility_e2e";

describe("parseResetCodeArgs (helper E2E, TQ-6)", () => {
  it("chuẩn hoá email, mặc định hạn 600 giây, nhận hạn tuỳ chọn (kể cả âm = đã hết hạn)", () => {
    expect(parseResetCodeArgs([" An@Test.Local ", "012345"], E2E)).toEqual({
      email: "an@test.local",
      code: "012345",
      expiresInSeconds: DEFAULT_EXPIRES_IN_SECONDS,
    });
    expect(parseResetCodeArgs(["a@b.vn", "123456", "30"], E2E).expiresInSeconds).toBe(30);
    expect(parseResetCodeArgs(["a@b.vn", "123456", "-5"], E2E).expiresInSeconds).toBe(-5);
  });

  it("từ chối database không phải *_e2e (và không có URL)", () => {
    expect(() => parseResetCodeArgs(["a@b.vn", "123456"], "mysql://u:p@h/sports_facility")).toThrow(
      /_e2e/,
    );
    expect(() => parseResetCodeArgs(["a@b.vn", "123456"], undefined)).toThrow(/_e2e/);
  });

  it("từ chối tham số sai", () => {
    for (const argv of [
      [],
      ["a@b.vn"],
      ["khong-email", "123456"],
      ["a@b.vn", "12345"],
      ["a@b.vn", "12a456"],
    ]) {
      expect(() => parseResetCodeArgs(argv, E2E)).toThrow();
    }
    expect(() => parseResetCodeArgs(["a@b.vn", "123456", "abc"], E2E)).toThrow();
    expect(() => parseResetCodeArgs(["a@b.vn", "123456", "999999999"], E2E)).toThrow();
  });

  it("thông báo lỗi không chứa mã", () => {
    try {
      parseResetCodeArgs(["a@b.vn", "12a456"], E2E);
    } catch (err) {
      expect(String(err)).not.toContain("12a456");
    }
  });
});
