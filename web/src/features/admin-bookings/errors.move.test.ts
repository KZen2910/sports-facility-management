import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS } from "@/lib/api";
import {
  MOVE_FALLBACK_MESSAGE,
  isStaleMoveError,
  moveErrorMessage,
  moveMessageForCode,
  priceChangedTotal,
} from "./errors";

// admin-calendar-dnd TC-131 (AC-01.5, AC-01.6, AC-02.5, AC-03.2): từng mã lỗi → đúng câu trong bảng
// "Thông báo theo mã lỗi" của requirements; không câu nào chứa mã HTTP hay tên mã.

const err = (status: number, code: string, details?: unknown, message = "server") =>
  new ApiError(status, code, message, details);

const CASES: Array<[number, string, string]> = [
  [409, "BOOKING_CONFLICT", "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác"],
  [409, "BOOKING_CHANGED", "Đơn vừa được thay đổi, lịch đã được tải lại"],
  [422, "BOOKING_NOT_MOVABLE", "Đơn này không thể dời"],
  [422, "NO_CHANGE", "Đơn đã ở đúng sân và giờ này"],
  [422, "COURT_NOT_IN_VENUE", "Chỉ dời được sang sân trong cùng cụm"],
  [422, "SPORT_MISMATCH", "Chỉ dời được sang sân cùng môn"],
  [422, "COURT_UNAVAILABLE", "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác"],
  [422, "PAST_TIME", "Không thể dời sang khung giờ đã qua"],
  [422, "OUT_OF_MOVE_WINDOW", "Chỉ dời được tới tối đa 84 ngày từ hôm nay"],
  [422, "NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này"],
  [422, "UNDO_NOT_AVAILABLE", "Không thể hoàn tác thao tác này nữa"],
  [404, "NOT_FOUND", "Không tìm thấy đơn"],
  [403, "DEMO_ACCOUNT_READONLY", "Tài khoản demo không được dời đơn này"],
  [429, TOO_MANY_REQUESTS, "Bạn dời đơn quá nhiều lần, vui lòng thử lại sau 15 phút"],
  [503, "SERVER_BUSY", "Không dời được đơn, vui lòng thử lại"],
  [500, "INTERNAL_ERROR", "Không dời được đơn, vui lòng thử lại"],
  [0, NETWORK_ERROR, "Không dời được đơn, vui lòng thử lại"],
  [502, INVALID_RESPONSE, "Không dời được đơn, vui lòng thử lại"],
  [400, "BAD_REQUEST", "Không dời được đơn, vui lòng thử lại"],
  [500, "MA_LA_CHUA_BIET", "Không dời được đơn, vui lòng thử lại"],
];

describe("TC-131 moveErrorMessage", () => {
  it.each(CASES)("%i %s → câu tiếng Việt", (status, code, expected) => {
    expect(moveErrorMessage(err(status, code))).toBe(expected);
  });

  it("hoàn tác: BOOKING_CONFLICT dùng câu riêng", () => {
    expect(moveErrorMessage(err(409, "BOOKING_CONFLICT"), "undo")).toBe(
      "Không hoàn tác được: khung giờ cũ vừa có người đặt",
    );
    // mã khác giữ nguyên câu chung
    expect(moveErrorMessage(err(422, "UNDO_NOT_AVAILABLE"), "undo")).toBe(
      "Không thể hoàn tác thao tác này nữa",
    );
  });

  it("PRICE_CHANGED chèn giá mới; thiếu / sai details thì câu chung", () => {
    const nbsp = " ";
    expect(
      moveErrorMessage(err(409, "PRICE_CHANGED", { totalPrice: "360000", breakdown: [] })),
    ).toBe(`Giá đã thay đổi thành 360.000${nbsp}₫, vui lòng xác nhận lại`);
    for (const details of [undefined, null, {}, { totalPrice: 360000 }, { totalPrice: "abc" }]) {
      expect(moveErrorMessage(err(409, "PRICE_CHANGED", details))).toBe(
        "Giá đã thay đổi, vui lòng xác nhận lại",
      );
    }
    expect(priceChangedTotal(err(409, "PRICE_CHANGED", { totalPrice: "360000" }))).toBe("360000");
    expect(priceChangedTotal(err(409, "BOOKING_CONFLICT", { totalPrice: "360000" }))).toBeNull();
  });

  it("OUTSIDE_OPENING_HOURS lấy câu có giờ mở cửa của API; rỗng → câu chung", () => {
    const withHours = "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 22:00)";
    expect(moveErrorMessage(err(422, "OUTSIDE_OPENING_HOURS", undefined, withHours))).toBe(
      withHours,
    );
    expect(moveErrorMessage(err(422, "OUTSIDE_OPENING_HOURS", undefined, "  "))).toBe(
      "Khung giờ này nằm ngoài giờ mở cửa của sân",
    );
  });

  it("401 / 403 dùng câu chung của lib; lỗi không phải ApiError → câu chung của dời đơn", () => {
    expect(moveErrorMessage(err(401, "SESSION_EXPIRED"))).toBe(
      "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
    );
    expect(moveErrorMessage(err(403, "FORBIDDEN"))).toBe(
      "Bạn không có quyền thực hiện thao tác này",
    );
    expect(moveErrorMessage(new TypeError("boom"))).toBe(MOVE_FALLBACK_MESSAGE);
  });

  it("không câu nào chứa mã HTTP, tên mã hay chữ kỹ thuật", () => {
    const all = [
      ...CASES.map(([status, code]) => moveErrorMessage(err(status, code))),
      ...CASES.map(([status, code]) => moveErrorMessage(err(status, code), "undo")),
      moveErrorMessage(err(409, "PRICE_CHANGED", { totalPrice: "360000" })),
    ];
    for (const message of all) {
      expect(message).not.toMatch(/\b(400|401|403|404|409|422|429|500|502|503)\b/);
      expect(message).not.toMatch(/[A-Z]{3,}_[A-Z_]+|Internal|Error|undefined|null/);
    }
  });

  it("moveMessageForCode: mã web tự phát hiện, mã lạ → câu chung", () => {
    expect(moveMessageForCode("BOOKING_CONFLICT")).toBe(
      "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác",
    );
    expect(moveMessageForCode("???")).toBe(MOVE_FALLBACK_MESSAGE);
  });
});

describe("isStaleMoveError", () => {
  it.each([
    "BOOKING_CHANGED",
    "BOOKING_CONFLICT",
    "BOOKING_NOT_MOVABLE",
    "NOT_FOUND",
    "UNDO_NOT_AVAILABLE",
  ])("%s → tải lại lịch", (code) => expect(isStaleMoveError(err(409, code))).toBe(true));
  it.each(["SERVER_BUSY", "PRICE_CHANGED", NETWORK_ERROR, "PAST_TIME"])(
    "%s → không tải lại",
    (code) => expect(isStaleMoveError(err(500, code))).toBe(false),
  );
  it("không phải ApiError → false", () => expect(isStaleMoveError(new Error("x"))).toBe(false));
});
