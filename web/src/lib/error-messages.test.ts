import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "./api";
import {
  MEDIA_FALLBACK_MESSAGE,
  getMediaErrorMessage,
  isRetryableMediaError,
  mediaErrorMessageFor,
  getErrorMessage,
  profileMediaErrorMessage,
} from "./error-messages";

// TC-775 (AC-05.4): mỗi mã trong bảng 2.6 ra đúng câu tiếng Việt, không lộ kỹ thuật
const CASES: [string, string][] = [
  ["MEDIA_FILE_REQUIRED", "Vui lòng chọn một ảnh"],
  ["FORBIDDEN", "Bạn không có quyền thực hiện thao tác này"],
  ["DEMO_ACCOUNT_READONLY", "Tài khoản demo không được thực hiện thao tác này"],
  ["MEDIA_UPLOAD_TIMEOUT", "Không tải được ảnh, vui lòng thử lại"],
  ["MEDIA_FILE_TOO_LARGE", "Ảnh quá lớn (tối đa 5 MB)"],
  ["MEDIA_UNSUPPORTED_TYPE", "Chỉ nhận ảnh JPG, PNG hoặc WebP"],
  ["MEDIA_DIMENSIONS_TOO_LARGE", "Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh)"],
  ["MEDIA_DIMENSIONS_TOO_SMALL", "Ảnh quá nhỏ (tối thiểu 800×500 px)"],
  ["TOO_MANY_REQUESTS", "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút"],
  ["MEDIA_UPLOAD_IN_PROGRESS", "Đang tải một ảnh khác, vui lòng chờ"],
  ["MEDIA_STORAGE_FAILED", "Không tải được ảnh, vui lòng thử lại"],
  ["MEDIA_DISABLED", "Chức năng tải ảnh chưa được bật"],
  ["SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"],
];

describe("câu lỗi tải ảnh", () => {
  it.each(CASES)("%s → câu tiếng Việt", (code, expected) => {
    const message = getMediaErrorMessage(new ApiError(400, code, "technical message"));
    expect(message).toBe(expected);
    expect(mediaErrorMessageFor(code)).toBe(expected);
    expect(message).not.toMatch(/HTTP|\b[45]\d\d\b(?!\s*px)|Cloudinary|sharp|MEDIA_/i);
  });

  it("mã lạ, lỗi không phải ApiError, mất mạng → câu chung của việc tải ảnh", () => {
    expect(getMediaErrorMessage(new ApiError(500, "WHATEVER", "boom"))).toBe(
      MEDIA_FALLBACK_MESSAGE,
    );
    expect(getMediaErrorMessage(new Error("x"))).toBe(MEDIA_FALLBACK_MESSAGE);
    expect(getMediaErrorMessage(new ApiError(0, NETWORK_ERROR, "offline"))).toBe(
      MEDIA_FALLBACK_MESSAGE,
    );
    expect(mediaErrorMessageFor(undefined)).toBe(MEDIA_FALLBACK_MESSAGE);
  });
});

describe("isRetryableMediaError", () => {
  it.each([
    NETWORK_ERROR,
    "TOO_MANY_REQUESTS",
    "SERVER_BUSY",
    "INTERNAL_ERROR",
    "MEDIA_UPLOAD_TIMEOUT",
    "MEDIA_STORAGE_FAILED",
  ])("%s → có thể thử lại", (code) => {
    expect(isRetryableMediaError(code)).toBe(true);
  });

  it.each([
    "MEDIA_UNSUPPORTED_TYPE",
    "MEDIA_FILE_TOO_LARGE",
    "MEDIA_DIMENSIONS_TOO_SMALL",
    "MEDIA_DIMENSIONS_TOO_LARGE",
    "MEDIA_FILE_REQUIRED",
    "DEMO_ACCOUNT_READONLY",
    "FORBIDDEN",
    undefined,
  ])("%s → không thử lại", (code) => {
    expect(isRetryableMediaError(code)).toBe(false);
  });
});

describe("câu lỗi ảnh hồ sơ và phiên (account-tabs 2.6, 9.2.5)", () => {
  it("MEDIA_DIMENSIONS_TOO_SMALL theo loại ảnh", () => {
    expect(profileMediaErrorMessage("MEDIA_DIMENSIONS_TOO_SMALL", "avatar")).toBe(
      "Ảnh quá nhỏ (tối thiểu 256×256 px)",
    );
    expect(profileMediaErrorMessage("MEDIA_DIMENSIONS_TOO_SMALL", "cover")).toBe(
      "Ảnh quá nhỏ (tối thiểu 1200×400 px)",
    );
  });

  it("mã khác dùng bảng ảnh chung; mã lạ / không có → câu chung", () => {
    expect(profileMediaErrorMessage("MEDIA_FILE_TOO_LARGE", "avatar")).toBe(
      "Ảnh quá lớn (tối đa 5 MB)",
    );
    expect(profileMediaErrorMessage("WHATEVER", "cover")).toBe(MEDIA_FALLBACK_MESSAGE);
    expect(profileMediaErrorMessage(undefined, "cover")).toBe(MEDIA_FALLBACK_MESSAGE);
  });

  it("SESSION_NOT_FOUND và các mã hồ sơ có câu tiếng Việt", () => {
    expect(getErrorMessage(new ApiError(404, "SESSION_NOT_FOUND", "x"))).toBe(
      "Phiên không tồn tại hoặc đã đăng xuất",
    );
    expect(getErrorMessage(new ApiError(403, "FORBIDDEN", "x"))).toBe(
      "Bạn không có quyền thực hiện thao tác này",
    );
    expect(getErrorMessage(new ApiError(403, "DEMO_ACCOUNT_READONLY", "x"))).toBe(
      "Tài khoản demo không được thực hiện thao tác này",
    );
  });
});
