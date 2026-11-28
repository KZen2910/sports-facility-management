import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { isFinalCodeError, myCodeErrorMessage, verifyErrorMessage } from "./errors";

const err = (status: number, code: string) => new ApiError(status, code, "x");

describe("verifyErrorMessage", () => {
  it.each([
    ["INVALID_CHECK_IN_CODE", 400, "Mã không hợp lệ"],
    ["CHECK_IN_CODE_EXPIRED", 422, "Mã đã hết hạn"],
    ["CHECK_IN_CODE_NOT_TODAY", 422, "đơn ngày khác"],
    ["CHECK_IN_CODE_UNAVAILABLE", 409, "không còn dùng được mã"],
    ["NOT_FOUND", 404, "không thuộc cụm sân"],
  ])("%s → câu tiếng Việt, không lộ mã lỗi", (code, status, text) => {
    const message = verifyErrorMessage(err(status, code));
    expect(message).toContain(text);
    expect(message).not.toMatch(/[A-Z]{3,}_[A-Z_]+|\b(400|404|409|422)\b/);
  });

  it("lỗi mạng và mã lạ → câu chung", () => {
    expect(verifyErrorMessage(err(0, NETWORK_ERROR))).toContain("kết nối");
    expect(verifyErrorMessage(err(500, "WHATEVER"))).toBe("Đã có lỗi xảy ra, vui lòng thử lại");
  });
});

describe("myCodeErrorMessage", () => {
  it("đơn không dùng được mã / không tìm thấy", () => {
    expect(myCodeErrorMessage(err(409, "CHECK_IN_CODE_UNAVAILABLE"))).toContain("đã huỷ");
    expect(myCodeErrorMessage(err(404, "NOT_FOUND"))).toBe("Không tìm thấy đơn này");
  });
});

describe("isFinalCodeError", () => {
  it("lỗi của mã: không thử lại cùng mã", () => {
    for (const code of [
      "INVALID_CHECK_IN_CODE",
      "CHECK_IN_CODE_EXPIRED",
      "CHECK_IN_CODE_NOT_TODAY",
      "CHECK_IN_CODE_UNAVAILABLE",
      "NOT_FOUND",
    ]) {
      expect(isFinalCodeError(err(400, code))).toBe(true);
    }
  });

  it("lỗi tạm thời: cho thử lại", () => {
    expect(isFinalCodeError(err(0, NETWORK_ERROR))).toBe(false);
    expect(isFinalCodeError(err(503, "SERVER_BUSY"))).toBe(false);
    expect(isFinalCodeError(new Error("x"))).toBe(false);
  });
});
