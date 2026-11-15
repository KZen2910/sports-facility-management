import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import {
  PASSWORD_ERROR_MESSAGES,
  PROFILE_ERROR_MESSAGES,
  SAVE_FALLBACK_MESSAGE,
  accountFormOutcome,
} from "./errors";

// my-account TC-111 (BR-14, bảng 4.3) phần 2 form hồ sơ.

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "message kỹ thuật", details);

const profile = (error: unknown) =>
  accountFormOutcome(error, { fields: ["name", "phone"], messages: PROFILE_ERROR_MESSAGES });

const password = (error: unknown) =>
  accountFormOutcome(error, {
    fields: ["currentPassword", "newPassword", "confirmPassword"],
    messages: PASSWORD_ERROR_MESSAGES,
    fieldCodes: { INVALID_CURRENT_PASSWORD: "currentPassword" },
  });

describe("accountFormOutcome – 403 DEMO_ACCOUNT_READONLY (review M1)", () => {
  it("cả 2 form: khối báo câu tiếng Việt, không chuyển /login", () => {
    const expected = {
      kind: "form",
      fieldErrors: [],
      banner: "Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ",
      conflict: false,
    };
    expect(profile(err(403, "DEMO_ACCOUNT_READONLY"))).toEqual(expected);
    expect(password(err(403, "DEMO_ACCOUNT_READONLY"))).toEqual(expected);
  });
});

describe("accountFormOutcome – đổi mật khẩu", () => {
  it("422 INVALID_CURRENT_PASSWORD → dưới ô mật khẩu hiện tại", () => {
    expect(password(err(422, "INVALID_CURRENT_PASSWORD"))).toEqual({
      kind: "form",
      fieldErrors: [{ field: "currentPassword", message: "Mật khẩu hiện tại không đúng" }],
      banner: null,
      conflict: false,
    });
  });

  it("409 PASSWORD_CHANGE_CONFLICT → khối báo + tải lại, không chuyển /login", () => {
    expect(password(err(409, "PASSWORD_CHANGE_CONFLICT"))).toEqual({
      kind: "form",
      fieldErrors: [],
      banner: "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang",
      conflict: true,
    });
  });

  it("429 → câu 15 phút", () => {
    expect(password(err(429, "TOO_MANY_REQUESTS"))).toMatchObject({
      banner: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
    });
  });

  it("400 có details → lỗi theo ô (chỉ ô có trên form)", () => {
    const details = [
      { field: "newPassword", message: "Mật khẩu mới phải khác mật khẩu hiện tại" },
      { field: "role", message: "x" },
    ];
    expect(password(err(400, "BAD_REQUEST", details))).toEqual({
      kind: "form",
      fieldErrors: [{ field: "newPassword", message: "Mật khẩu mới phải khác mật khẩu hiện tại" }],
      banner: null,
      conflict: false,
    });
  });
});

describe("accountFormOutcome – hồ sơ", () => {
  it("429 → câu thao tác quá nhanh", () => {
    expect(profile(err(429, "TOO_MANY_REQUESTS"))).toMatchObject({
      banner: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    });
  });

  it("400 details họ tên → dưới ô", () => {
    const details = [{ field: "name", message: "Họ tên cần từ 2 đến 100 ký tự" }];
    expect(profile(err(400, "BAD_REQUEST", details))).toMatchObject({
      fieldErrors: [{ field: "name", message: "Họ tên cần từ 2 đến 100 ký tự" }],
      banner: null,
    });
  });
});

describe("accountFormOutcome – chung", () => {
  it.each(["UNAUTHORIZED", "SESSION_EXPIRED"])("401 %s → chuyển /login", (code) => {
    expect(profile(err(401, code))).toEqual({ kind: "login" });
    expect(password(err(401, code))).toEqual({ kind: "login" });
  });

  it.each([
    [0, NETWORK_ERROR],
    [500, "INTERNAL_ERROR"],
    [503, "SERVER_BUSY"],
    [502, "INVALID_RESPONSE"],
    [418, "MA_LA"],
  ])("%i %s → Không lưu được", (status, code) => {
    expect(profile(err(status, code))).toMatchObject({ banner: SAVE_FALLBACK_MESSAGE });
    expect(password(err(status, code))).toMatchObject({ banner: SAVE_FALLBACK_MESSAGE });
  });

  it("không phải ApiError → Không lưu được", () => {
    expect(profile(new Error("x"))).toMatchObject({ banner: SAVE_FALLBACK_MESSAGE });
  });

  it("không câu nào chứa mã HTTP hay tên mã", () => {
    for (const message of [
      ...Object.values(PROFILE_ERROR_MESSAGES),
      ...Object.values(PASSWORD_ERROR_MESSAGES),
      SAVE_FALLBACK_MESSAGE,
    ]) {
      expect(message).not.toMatch(/[A-Z_]{4,}|\b\d{3}\b/);
    }
  });
});
