import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { DEFAULT_ERROR_MESSAGE, getErrorMessage } from "@/lib/error-messages";
import { toFormError } from "@/lib/form-errors";
import {
  BOOKING_PRICE_ERROR_MESSAGES,
  PRICING_ERROR_MESSAGES,
  detailMessages,
  isStaleDataError,
  pricingErrorMessage,
} from "./errors";

// TC-116 (design 2.10, Q-QA-02, CLAUDE.md): câu tiếng Việt theo error.code, details vào đúng ô.

describe("bảng câu thông báo bảng giá (design 2.10)", () => {
  it.each([
    ["COURT_NOT_FOUND", "Không tìm thấy sân con"],
    ["INVALID_TARGET_COURT", "Danh sách sân con không hợp lệ, vui lòng tải lại"],
    ["SPORT_MISMATCH", "Chỉ sao chép được sang sân con cùng môn"],
    ["SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại"],
  ])("%s → câu đúng bảng", (code, expected) => {
    expect(PRICING_ERROR_MESSAGES[code]).toBe(expected);
    expect(pricingErrorMessage(new ApiError(422, code, "x"), "copy-courts")).toBe(expected);
  });

  it("403 dùng câu chung, không lộ mã HTTP", () => {
    expect(pricingErrorMessage(new ApiError(403, "FORBIDDEN", "x"), "day-editor")).toBe(
      "Bạn không có quyền thực hiện thao tác này",
    );
  });

  it("mã lạ / lỗi mạng → câu chung, không có mã HTTP", () => {
    const message = pricingErrorMessage(new ApiError(500, "WHATEVER", "stack"), "load");
    expect(message).toBe(DEFAULT_ERROR_MESSAGE);
    expect(message).not.toMatch(/\d{3}/);
    expect(pricingErrorMessage(new ApiError(0, NETWORK_ERROR, "x"), "load")).toMatch(/mạng/);
  });

  it("NO_PRICE_RULE có trong bảng lỗi đặt sân (AC-05.5)", () => {
    expect(
      getErrorMessage(new ApiError(422, "NO_PRICE_RULE", "x"), BOOKING_PRICE_ERROR_MESSAGES),
    ).toBe("Sân chưa có giá cho khung giờ này");
  });
});

describe("PRICE_SOURCE_EMPTY: một mã, câu theo dialog (Q-QA-02)", () => {
  const error = new ApiError(422, "PRICE_SOURCE_EMPTY", "message của API");

  it("dialog áp dụng cho ngày khác", () => {
    expect(pricingErrorMessage(error, "copy-days")).toBe("Ngày này chưa có khung giá để sao chép");
  });

  it("dialog sao chép sang sân khác", () => {
    expect(pricingErrorMessage(error, "copy-courts")).toBe("Sân con chưa có bảng giá để sao chép");
  });
});

describe("toFormError đọc details của mã trong danh sách cho phép (design 4)", () => {
  const fields = ["rules.0.startTime", "rules.1.startTime", "rules.1.pricePerHour"] as const;
  const form = (error: unknown) => toFormError(error, { fields, messages: PRICING_ERROR_MESSAGES });

  it("422 PRICE_OUTSIDE_OPENING_HOURS → lỗi dưới đúng khung, không thông báo chung", () => {
    const message = "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00";
    const error = new ApiError(422, "PRICE_OUTSIDE_OPENING_HOURS", message, [
      { field: "rules.1.startTime", message },
    ]);
    expect(form(error)).toEqual({
      fieldErrors: [{ field: "rules.1.startTime", message }],
      banner: null,
    });
  });

  it("400 BAD_REQUEST vẫn vào đúng ô", () => {
    const error = new ApiError(400, "BAD_REQUEST", "x", [
      { field: "rules.1.pricePerHour", message: "Vui lòng nhập giá" },
    ]);
    expect(form(error).fieldErrors).toEqual([
      { field: "rules.1.pricePerHour", message: "Vui lòng nhập giá" },
    ]);
  });

  it("details không khớp ô nào / không phải mảng → thông báo chung theo mã", () => {
    const outside = new ApiError(422, "PRICE_OUTSIDE_OPENING_HOURS", "x", [
      { field: "fromDay", message: "y" },
    ]);
    expect(form(outside)).toEqual({
      fieldErrors: [],
      banner: PRICING_ERROR_MESSAGES.PRICE_OUTSIDE_OPENING_HOURS,
    });
    expect(form(new ApiError(409, "X", "x", { count: 2 })).banner).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("mã ngoài danh sách cho phép → không đọc details lên ô (L3)", () => {
    const error = new ApiError(409, "X", "x", [{ field: "rules.0.startTime", message: "lạ" }]);
    expect(form(error)).toEqual({ fieldErrors: [], banner: DEFAULT_ERROR_MESSAGE });
  });

  it('503 SERVER_BUSY → "Hệ thống đang bận, vui lòng thử lại"', () => {
    const busy = new ApiError(503, "SERVER_BUSY", "x");
    expect(form(busy).banner).toBe("Hệ thống đang bận, vui lòng thử lại");
    expect(pricingErrorMessage(busy, "copy-courts")).toBe("Hệ thống đang bận, vui lòng thử lại");
    expect(pricingErrorMessage(busy, "load")).toBe("Hệ thống đang bận, vui lòng thử lại");
  });
});

describe("detailMessages (lỗi sao chép, AC-04.3)", () => {
  it("lấy câu trong details, bỏ trùng", () => {
    const error = new ApiError(422, "PRICE_OUTSIDE_OPENING_HOURS", "a", [
      {
        field: "targetCourtIds",
        message: "Sân 5 (Cụm XYZ): khung 05:00 – 06:00 nằm ngoài giờ mở cửa",
      },
      {
        field: "targetCourtIds",
        message: "Sân 6 (Cụm XYZ): khung 05:00 – 06:00 nằm ngoài giờ mở cửa",
      },
      {
        field: "targetCourtIds",
        message: "Sân 6 (Cụm XYZ): khung 05:00 – 06:00 nằm ngoài giờ mở cửa",
      },
    ]);
    expect(detailMessages(error)).toHaveLength(2);
  });

  it("details sai dạng → rỗng", () => {
    expect(detailMessages(new ApiError(422, "X", "a", { count: 1 }))).toEqual([]);
    expect(detailMessages(new ApiError(422, "X", "a", [{ field: "x" }]))).toEqual([]);
    expect(detailMessages(new Error("x"))).toEqual([]);
  });
});

describe("isStaleDataError (BUG-01: tải lại bảng giá khi giờ mở cửa đã đổi)", () => {
  it.each(["PRICE_OUTSIDE_OPENING_HOURS", "COURT_NOT_FOUND"])("%s → true", (code) => {
    expect(isStaleDataError(new ApiError(422, code, "x"))).toBe(true);
  });

  it.each([
    ["BAD_REQUEST", new ApiError(400, "BAD_REQUEST", "x")],
    ["SERVER_BUSY", new ApiError(503, "SERVER_BUSY", "x")],
    ["lỗi mạng", new ApiError(0, NETWORK_ERROR, "x")],
    ["không phải ApiError", new Error("PRICE_OUTSIDE_OPENING_HOURS")],
  ])("%s → false", (_, error) => {
    expect(isStaleDataError(error)).toBe(false);
  });
});
