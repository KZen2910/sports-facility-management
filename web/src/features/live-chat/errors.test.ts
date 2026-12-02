import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import { DEFAULT_ERROR_MESSAGE } from "@/lib/error-messages";
import { chatErrorMessage, errorCodeOf, isRetryable, isSessionError } from "./errors";

// live-chat TC-205: map error.code → câu tiếng Việt, không lộ mã HTTP hay lỗi kỹ thuật.

const err = (status: number, code: string) => new ApiError(status, code, "english message");

describe("chatErrorMessage (TC-205)", () => {
  it.each([
    [404, "CHAT_NOT_FOUND", "Không tìm thấy cuộc trò chuyện"],
    [409, "CHAT_CLOSED", "Cuộc trò chuyện đã kết thúc. Bạn có thể bắt đầu cuộc mới"],
    [422, "CHAT_VENUE_UNAVAILABLE", "Cụm sân này hiện không nhận tin nhắn, vui lòng chọn cụm khác"],
    [429, "CHAT_DAILY_LIMIT", "Bạn đã mở quá nhiều cuộc trò chuyện hôm nay, vui lòng thử lại sau"],
    [429, "TOO_MANY_REQUESTS", "Bạn gửi nhanh quá, vui lòng đợi một chút"],
    [503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"],
    [401, "SESSION_EXPIRED", "Phiên đăng nhập đã hết, vui lòng đăng nhập lại"],
    [401, "UNAUTHORIZED", "Phiên đăng nhập đã hết, vui lòng đăng nhập lại"],
  ])("%i %s", (status, code, text) => {
    expect(chatErrorMessage(err(status, code))).toBe(text);
  });

  it("mất mạng và phản hồi sai dạng dùng câu chung của site", () => {
    expect(chatErrorMessage(new ApiError(0, NETWORK_ERROR, "x"))).toMatch(/Không kết nối/);
    expect(chatErrorMessage(new ApiError(502, INVALID_RESPONSE, "x"))).toMatch(/sự cố/);
  });

  it("mã lạ và lỗi không phải ApiError → câu mặc định, không lộ message gốc hay mã HTTP", () => {
    for (const value of [err(500, "WHATEVER"), new Error("TypeError: x is undefined"), null]) {
      const text = chatErrorMessage(value);
      expect(text).toBe(DEFAULT_ERROR_MESSAGE);
      expect(text).not.toMatch(/500|undefined|english/);
    }
  });
});

describe("phân loại lỗi", () => {
  it("errorCodeOf", () => {
    expect(errorCodeOf(err(409, "CHAT_CLOSED"))).toBe("CHAT_CLOSED");
    expect(errorCodeOf(new Error("x"))).toBeNull();
  });

  it("isSessionError: 401 và SESSION_EXPIRED", () => {
    expect(isSessionError(err(401, "UNAUTHORIZED"))).toBe(true);
    expect(isSessionError(err(401, "SESSION_EXPIRED"))).toBe(true);
    expect(isSessionError(err(409, "CHAT_CLOSED"))).toBe(false);
  });

  it("isRetryable: chỉ lỗi mạng và 5xx giữ tin để Thử lại; 4xx thì trả nội dung về ô nhập", () => {
    expect(isRetryable(new ApiError(0, NETWORK_ERROR, "x"))).toBe(true);
    expect(isRetryable(err(503, "SERVER_BUSY"))).toBe(true);
    expect(isRetryable(err(500, "INTERNAL_ERROR"))).toBe(true);
    expect(isRetryable(err(429, "TOO_MANY_REQUESTS"))).toBe(false);
    expect(isRetryable(err(409, "CHAT_CLOSED"))).toBe(false);
    expect(isRetryable(err(401, "UNAUTHORIZED"))).toBe(false);
    expect(isRetryable(err(404, "CHAT_NOT_FOUND"))).toBe(false);
  });
});
