import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import {
  CANCEL_FALLBACK_MESSAGE,
  SERIES_CANCEL_FALLBACK_MESSAGE,
  cancelErrorOutcome,
  seriesCancelOutcome,
} from "./errors";

// my-account TC-111 (BR-14, bảng 4.3) phần huỷ đơn.

const err = (status: number, code: string) => new ApiError(status, code, "message kỹ thuật");

describe("cancelErrorOutcome", () => {
  it.each([
    [422, "CANCEL_DEADLINE_PASSED", "Chỉ huỷ được trước giờ chơi 24 giờ"],
    [409, "BOOKING_ALREADY_CANCELLED", "Đơn này đã được huỷ trước đó"],
    [422, "BOOKING_NOT_CANCELLABLE", "Đơn này không thể huỷ"],
    [404, "NOT_FOUND", "Không tìm thấy đơn"],
  ])("%i %s → đóng hộp, toast, tải lại", (status, code, message) => {
    expect(cancelErrorOutcome(err(status, code))).toEqual({
      kind: "toast",
      message,
      refetch: true,
    });
  });

  it.each(["UNAUTHORIZED", "SESSION_EXPIRED"])("401 %s → chuyển /login", (code) => {
    expect(cancelErrorOutcome(err(401, code))).toEqual({ kind: "login" });
  });

  it("403 → câu chỉ khách hàng", () => {
    expect(cancelErrorOutcome(err(403, "FORBIDDEN"))).toEqual({
      kind: "toast",
      message: "Chỉ tài khoản khách hàng có đơn đặt sân",
      refetch: false,
    });
  });

  it("429 → giữ hộp, câu thao tác quá nhanh", () => {
    expect(cancelErrorOutcome(err(429, "TOO_MANY_REQUESTS"))).toEqual({
      kind: "inline",
      message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    });
  });

  it.each([
    [503, "SERVER_BUSY"],
    [500, "INTERNAL_ERROR"],
    [0, NETWORK_ERROR],
    [502, "INVALID_RESPONSE"],
    [418, "MA_LA"],
  ])("%i %s → giữ hộp, câu thử lại", (status, code) => {
    expect(cancelErrorOutcome(err(status, code))).toEqual({
      kind: "inline",
      message: CANCEL_FALLBACK_MESSAGE,
    });
  });

  it("lỗi không phải ApiError → câu thử lại", () => {
    expect(cancelErrorOutcome(new Error("x"))).toEqual({
      kind: "inline",
      message: CANCEL_FALLBACK_MESSAGE,
    });
  });

  it("không câu nào chứa mã HTTP hay tên mã", () => {
    const codes = [
      "CANCEL_DEADLINE_PASSED",
      "BOOKING_ALREADY_CANCELLED",
      "BOOKING_NOT_CANCELLABLE",
      "NOT_FOUND",
      "FORBIDDEN",
      "TOO_MANY_REQUESTS",
      "SERVER_BUSY",
    ];
    for (const code of codes) {
      const outcome = cancelErrorOutcome(err(400, code));
      const message = "message" in outcome ? outcome.message : "";
      expect(message).not.toMatch(/[A-Z_]{4,}|\b\d{3}\b/);
    }
  });
});

// recurring TC-101, TC-132 (design 4.4, 4.5)
describe("seriesCancelOutcome", () => {
  it.each([
    [
      422,
      "NOTHING_TO_CANCEL",
      "Chuỗi không còn buổi nào huỷ được (chỉ huỷ được buổi trước giờ chơi 24 giờ)",
    ],
    [404, "NOT_FOUND", "Không tìm thấy chuỗi định kỳ"],
  ])("%i %s → đóng hộp, toast, tải lại", (status, code, message) => {
    expect(seriesCancelOutcome(err(status, code))).toEqual({
      kind: "toast",
      message,
      refetch: true,
    });
  });

  it("401 → /login", () => {
    expect(seriesCancelOutcome(err(401, "SESSION_EXPIRED"))).toEqual({ kind: "login" });
  });

  it.each([
    [429, "TOO_MANY_REQUESTS"],
    [500, "INTERNAL_ERROR"],
    [503, "SERVER_BUSY"],
    [0, NETWORK_ERROR],
  ])("%i %s → giữ hộp, câu chung", (status, code) => {
    expect(seriesCancelOutcome(err(status, code))).toEqual({
      kind: "inline",
      message: SERIES_CANCEL_FALLBACK_MESSAGE,
    });
  });

  it("lỗi không phải ApiError → giữ hộp", () => {
    expect(seriesCancelOutcome(new Error("x")).kind).toBe("inline");
  });
});
