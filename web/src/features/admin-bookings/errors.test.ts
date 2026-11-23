import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS } from "@/lib/api";
import {
  BOOKING_NOT_FOUND_MESSAGE,
  CANCEL_FALLBACK_MESSAGE,
  FORBIDDEN_MESSAGE,
  cancelErrorOutcome,
  isStaleCancelError,
  readErrorMessage,
} from "./errors";

// admin-bookings TC-105 (bắt buộc): từng mã lỗi → đúng câu design 4.4, không câu nào chứa mã HTTP /
// tên mã.

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "server message", details);

const ALL_MESSAGES: string[] = [];
const record = <T extends { kind: string; message?: string }>(o: T): T => {
  if (o.message) ALL_MESSAGES.push(o.message);
  return o;
};

describe("TC-105 cancelErrorOutcome", () => {
  it.each([
    ["BOOKING_NOT_CANCELLABLE", 422, "Đơn này không thể huỷ"],
    ["BOOKING_ALREADY_CANCELLED", 409, "Đơn này đã được huỷ trước đó"],
    ["NOTHING_TO_CANCEL", 422, "Chuỗi không còn buổi nào huỷ được"],
  ])("%s → toast '%s'", (code, status, message) => {
    expect(record(cancelErrorOutcome(err(status as number, code), "booking"))).toEqual({
      kind: "toast",
      message,
    });
    expect(isStaleCancelError(err(status as number, code))).toBe(true);
  });

  it("NOT_FOUND theo ngữ cảnh đơn / chuỗi", () => {
    expect(record(cancelErrorOutcome(err(404, "NOT_FOUND"), "booking"))).toEqual({
      kind: "toast",
      message: BOOKING_NOT_FOUND_MESSAGE,
    });
    expect(record(cancelErrorOutcome(err(404, "NOT_FOUND"), "series"))).toEqual({
      kind: "toast",
      message: "Không tìm thấy chuỗi định kỳ",
    });
  });

  it("BAD_REQUEST có details.reason → lỗi dưới ô; thiếu details → câu chung", () => {
    const details = [{ field: "reason", message: "Lý do huỷ cần từ 5 đến 300 ký tự" }];
    expect(cancelErrorOutcome(err(400, "BAD_REQUEST", details), "booking")).toEqual({
      kind: "field",
      message: "Lý do huỷ cần từ 5 đến 300 ký tự",
    });
    expect(record(cancelErrorOutcome(err(400, "BAD_REQUEST"), "booking"))).toEqual({
      kind: "inline",
      message: CANCEL_FALLBACK_MESSAGE,
    });
  });

  it("401 → login; 403 → forbidden", () => {
    expect(cancelErrorOutcome(err(401, "UNAUTHORIZED"), "booking")).toEqual({ kind: "login" });
    expect(cancelErrorOutcome(err(401, "SESSION_EXPIRED"), "series")).toEqual({ kind: "login" });
    expect(cancelErrorOutcome(err(403, "FORBIDDEN"), "booking")).toEqual({ kind: "forbidden" });
  });

  it.each([
    ["mạng", err(0, NETWORK_ERROR)],
    ["500", err(500, "INTERNAL_ERROR")],
    ["502 không JSON", err(502, INVALID_RESPONSE)],
    ["503", err(503, "SERVER_BUSY")],
    ["mã lạ", err(418, "TEAPOT")],
    ["không phải ApiError", new Error("x")],
  ])("%s → hộp mở, câu chung", (_, error) => {
    expect(record(cancelErrorOutcome(error, "series"))).toEqual({
      kind: "inline",
      message: CANCEL_FALLBACK_MESSAGE,
    });
    expect(isStaleCancelError(error)).toBe(false);
  });
});

describe("TB-1 lỗi huỷ hộ của tài khoản demo và rate limit", () => {
  it("403 DEMO_ACCOUNT_READONLY → câu trong hộp, không refresh", () => {
    for (const target of ["booking", "series"] as const) {
      expect(record(cancelErrorOutcome(err(403, "DEMO_ACCOUNT_READONLY"), target))).toEqual({
        kind: "inline",
        message: "Tài khoản demo không được huỷ đơn này",
      });
    }
  });

  it("429 → câu huỷ quá nhiều lần trong hộp", () => {
    for (const target of ["booking", "series"] as const) {
      expect(record(cancelErrorOutcome(err(429, TOO_MANY_REQUESTS), target))).toEqual({
        kind: "inline",
        message: "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
      });
    }
    expect(isStaleCancelError(err(429, TOO_MANY_REQUESTS))).toBe(false);
  });
});

describe("TC-105 readErrorMessage", () => {
  it("FORBIDDEN, NOT_FOUND, VENUE_NOT_FOUND", () => {
    expect(readErrorMessage(err(403, "FORBIDDEN"))).toBe(FORBIDDEN_MESSAGE);
    expect(readErrorMessage(err(404, "NOT_FOUND"))).toBe("Không tìm thấy đơn");
    expect(readErrorMessage(err(404, "VENUE_NOT_FOUND"))).toBe("Không tìm thấy cụm sân");
  });

  it("BAD_REQUEST lấy câu theo trường (to, q); thiếu details → câu chung", () => {
    expect(
      readErrorMessage(
        err(400, "BAD_REQUEST", [{ field: "to", message: "Chỉ xem tối đa 92 ngày một lần" }]),
      ),
    ).toBe("Chỉ xem tối đa 92 ngày một lần");
    expect(
      readErrorMessage(err(400, "BAD_REQUEST", [{ field: "q", message: "Nhập ít nhất 2 ký tự" }])),
    ).toBe("Nhập ít nhất 2 ký tự");
    expect(readErrorMessage(err(400, "BAD_REQUEST"))).toBe(
      "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại",
    );
  });

  it("mạng / 5xx / 503 / 429 / mã lạ → câu tiếng Việt", () => {
    for (const e of [
      err(0, NETWORK_ERROR),
      err(500, "INTERNAL_ERROR"),
      err(503, "SERVER_BUSY"),
      err(429, TOO_MANY_REQUESTS),
      err(418, "TEAPOT"),
    ]) {
      const message = readErrorMessage(e);
      ALL_MESSAGES.push(message);
      expect(message.length).toBeGreaterThan(0);
    }
  });

  it("không câu nào chứa mã HTTP hay tên mã", () => {
    for (const message of ALL_MESSAGES) {
      expect(message).not.toMatch(/\b\d{3}\b|[A-Z]{2,}_[A-Z_]+|server message/);
    }
  });
});
