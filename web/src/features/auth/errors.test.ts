import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import {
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
