import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import {
  FORGOT_ERROR_MESSAGES,
  RESET_ERROR_MESSAGES,
  LOGIN_ERROR_MESSAGES,
  REGISTER_ERROR_MESSAGES,
  parseFieldErrors,
  toFormError,
} from "./errors";

const LOGIN_FIELDS = ["email", "password"] as const;
const REGISTER_FIELDS = ["name", "email", "password", "confirmPassword", "phone"] as const;

const login = (error: unknown) =>
  toFormError(error, { fields: LOGIN_FIELDS, messages: LOGIN_ERROR_MESSAGES });
const register = (error: unknown) =>
  toFormError(error, {
    fields: REGISTER_FIELDS,
    messages: REGISTER_ERROR_MESSAGES,
    fieldCodes: { EMAIL_TAKEN: "email" },
  });

describe("toFormError – đăng nhập", () => {
  it("TC-210: 401 INVALID_CREDENTIALS → một câu chung trên form", () => {
    const error = new ApiError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng");
    expect(login(error)).toEqual({ fieldErrors: [], banner: "Email hoặc mật khẩu không đúng" });
  });

  it("people TC-142: 403 ACCOUNT_DISABLED → câu ngừng hoạt động, không phải câu sai mật khẩu", () => {
    const error = new ApiError(403, "ACCOUNT_DISABLED", "...");
    expect(login(error)).toEqual({
      fieldErrors: [],
      banner: "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân",
    });
  });

  it("TC-212: 429 → câu giới hạn đăng nhập", () => {
    const error = new ApiError(429, "TOO_MANY_REQUESTS", "...");
    expect(login(error).banner).toBe(
      "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
    );
  });

  it("TC-228: lỗi mạng / 500 / phản hồi lạ → câu tiếng Việt, không lộ mã HTTP", () => {
    expect(login(new ApiError(0, NETWORK_ERROR, "x")).banner).toBe(
      "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại",
    );
    expect(login(new ApiError(500, "INTERNAL_ERROR", "Internal")).banner).toBe(
      "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
    );
    expect(login(new Error("boom")).banner).toBe("Đã có lỗi xảy ra, vui lòng thử lại");
  });

  it("400 có details → lỗi dưới từng ô", () => {
    const error = new ApiError(400, "BAD_REQUEST", "Dữ liệu không hợp lệ", [
      { field: "email", message: "Email không hợp lệ" },
    ]);
    expect(login(error)).toEqual({
      fieldErrors: [{ field: "email", message: "Email không hợp lệ" }],
      banner: null,
    });
  });

  it("400 không có details dùng được → câu chung", () => {
    const error = new ApiError(400, "BAD_REQUEST", "Dữ liệu gửi lên phải là JSON", [
      { field: "", message: "Dữ liệu gửi lên phải là JSON" },
    ]);
    expect(login(error)).toEqual({
      fieldErrors: [],
      banner: "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại",
    });
  });
});

describe("toFormError – đăng ký", () => {
  it("TC-202: 409 EMAIL_TAKEN → lỗi dưới ô email", () => {
    const error = new ApiError(409, "EMAIL_TAKEN", "Email này đã được sử dụng");
    expect(register(error)).toEqual({
      fieldErrors: [{ field: "email", message: "Email này đã được sử dụng" }],
      banner: null,
    });
  });

  it("400 → map details vào từng ô, mỗi ô một lỗi", () => {
    const error = new ApiError(400, "BAD_REQUEST", "Dữ liệu không hợp lệ", [
      { field: "name", message: "Vui lòng nhập họ tên" },
      { field: "name", message: "Họ tên cần từ 2 đến 100 ký tự" },
      { field: "phone", message: "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0" },
    ]);
    expect(register(error).fieldErrors).toEqual([
      { field: "name", message: "Vui lòng nhập họ tên" },
      { field: "phone", message: "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0" },
    ]);
  });

  it("429 → câu giới hạn đăng ký", () => {
    expect(register(new ApiError(429, "TOO_MANY_REQUESTS", "...")).banner).toBe(
      "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ",
    );
  });
});

describe("parseFieldErrors", () => {
  it("bỏ phần tử sai dạng và ô không có trên form", () => {
    expect(
      parseFieldErrors(
        [
          null,
          "x",
          { field: 1, message: "a" },
          { field: "role", message: "b" },
          { field: "email" },
        ],
        LOGIN_FIELDS,
      ),
    ).toEqual([]);
    expect(parseFieldErrors(undefined, LOGIN_FIELDS)).toEqual([]);
  });
});

describe("toFormError – quên mật khẩu (forgot-password-otp)", () => {
  const forgot = (error: unknown) =>
    toFormError(error, { fields: ["email"], messages: FORGOT_ERROR_MESSAGES });
  const reset = (error: unknown) =>
    toFormError(error, {
      fields: ["code", "newPassword", "confirmPassword"],
      messages: RESET_ERROR_MESSAGES,
    });

  it("TC-1082: INVALID_RESET_CODE → một câu chung, không lộ mã lỗi", () => {
    const result = reset(new ApiError(400, "INVALID_RESET_CODE", "x"));
    expect(result).toEqual({
      fieldErrors: [],
      banner:
        "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới",
    });
  });

  it("TC-1083: 429 ở cả hai bước → câu 15 phút", () => {
    const message = "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút";
    expect(forgot(new ApiError(429, "TOO_MANY_REQUESTS", "x")).banner).toBe(message);
    expect(reset(new ApiError(429, "TOO_MANY_REQUESTS", "x")).banner).toBe(message);
  });

  it("TC-1084: lỗi mạng, 5xx, phản hồi lạ → câu riêng của trang", () => {
    const message = "Không kết nối được máy chủ, vui lòng thử lại";
    for (const code of [NETWORK_ERROR, "INVALID_RESPONSE", "INTERNAL_ERROR"]) {
      expect(forgot(new ApiError(0, code, "x")).banner).toBe(message);
      expect(reset(new ApiError(500, code, "x")).banner).toBe(message);
    }
  });

  it("503 SERVER_BUSY dùng câu chung của hệ thống", () => {
    expect(reset(new ApiError(503, "SERVER_BUSY", "x")).banner).toBe(
      "Hệ thống đang bận, vui lòng thử lại",
    );
  });

  it("BAD_REQUEST có details → lỗi dưới từng ô", () => {
    const error = new ApiError(400, "BAD_REQUEST", "x", [
      { field: "code", message: "Mã xác nhận gồm 6 chữ số" },
      { field: "confirmPassword", message: "Mật khẩu nhập lại không khớp" },
    ]);
    expect(reset(error)).toEqual({
      fieldErrors: [
        { field: "code", message: "Mã xác nhận gồm 6 chữ số" },
        { field: "confirmPassword", message: "Mật khẩu nhập lại không khớp" },
      ],
      banner: null,
    });
  });

  it("không có câu nào nói 'mã cũ mất hiệu lực'", () => {
    for (const table of [FORGOT_ERROR_MESSAGES, RESET_ERROR_MESSAGES]) {
      for (const message of Object.values(table))
        expect(message).not.toMatch(/mất hiệu lực|mã cũ/i);
    }
  });
});
