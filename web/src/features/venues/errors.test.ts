import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { DEFAULT_ERROR_MESSAGE, getErrorMessage } from "@/lib/error-messages";
import { toFormError } from "@/lib/form-errors";
import {
  COURT_ERROR_MESSAGES,
  COURT_FIELD_CODES,
  SPORT_ERROR_MESSAGES,
  SPORT_FIELD_CODES,
  VENUE_ERROR_MESSAGES,
  VENUE_FIELD_CODES,
  hoursConflictMessage,
  isHoursConflict,
  isUnauthenticated,
} from "./errors";

// TC-183, TC-212 (design 2.10, CLAUDE.md): câu tiếng Việt theo error.code, lỗi nghiệp vụ vào đúng ô.

describe("bảng câu thông báo theo error.code (design 2.10)", () => {
  it.each([
    [VENUE_ERROR_MESSAGES, "VENUE_NOT_FOUND", "Không tìm thấy cụm sân"],
    [VENUE_ERROR_MESSAGES, "SLUG_TAKEN", "Đường dẫn này đã được dùng cho cụm sân khác"],
    [
      VENUE_ERROR_MESSAGES,
      "DEMO_ACCOUNT_READONLY",
      "Tài khoản demo chỉ đổi được ảnh mẫu, không sửa được ảnh đã tải lên",
    ],
    [COURT_ERROR_MESSAGES, "COURT_NOT_FOUND", "Không tìm thấy sân con"],
    [COURT_ERROR_MESSAGES, "COURT_NAME_TAKEN", "Tên sân con đã có trong cụm sân này"],
    [
      COURT_ERROR_MESSAGES,
      "COURT_HAS_BOOKINGS",
      "Sân con đã có đơn đặt, không đổi được môn. Hãy tạo sân con mới",
    ],
    [COURT_ERROR_MESSAGES, "INVALID_SPORT", "Môn không hợp lệ, vui lòng chọn lại"],
    [COURT_ERROR_MESSAGES, "SPORT_INACTIVE", "Môn này đang ngừng hoạt động"],
    [SPORT_ERROR_MESSAGES, "SPORT_NOT_FOUND", "Không tìm thấy môn"],
    [SPORT_ERROR_MESSAGES, "SPORT_NAME_TAKEN", "Môn này đã có"],
  ])("%#: %s → câu đúng bảng", (messages, code, expected) => {
    expect(getErrorMessage(new ApiError(409, code, "x"), messages)).toBe(expected);
  });

  it("401 / 403 dùng câu chung, không lộ mã HTTP", () => {
    expect(getErrorMessage(new ApiError(403, "FORBIDDEN", "x"), VENUE_ERROR_MESSAGES)).toBe(
      "Bạn không có quyền thực hiện thao tác này",
    );
    expect(getErrorMessage(new ApiError(401, "UNAUTHORIZED", "x"), VENUE_ERROR_MESSAGES)).toMatch(
      /đăng nhập/,
    );
  });

  it("mã lạ → câu chung", () => {
    const message = getErrorMessage(new ApiError(500, "WHATEVER", "stack"), VENUE_ERROR_MESSAGES);
    expect(message).toBe(DEFAULT_ERROR_MESSAGE);
    expect(message).not.toMatch(/\d{3}/);
  });
});

describe("lỗi nghiệp vụ hiển thị dưới từng ô (fieldCodes)", () => {
  const venueForm = (error: unknown) =>
    toFormError(error, {
      fields: ["name", "slug", "address", "description", "openTime", "closeTime"] as const,
      messages: VENUE_ERROR_MESSAGES,
      fieldCodes: VENUE_FIELD_CODES,
    });
  const courtForm = (error: unknown) =>
    toFormError(error, {
      fields: ["name", "sportId"] as const,
      messages: COURT_ERROR_MESSAGES,
      fieldCodes: COURT_FIELD_CODES,
    });
  const sportForm = (error: unknown) =>
    toFormError(error, {
      fields: ["name"] as const,
      messages: SPORT_ERROR_MESSAGES,
      fieldCodes: SPORT_FIELD_CODES,
    });

  it("SLUG_TAKEN → ô slug, không có thông báo chung", () => {
    expect(venueForm(new ApiError(409, "SLUG_TAKEN", "x"))).toEqual({
      fieldErrors: [{ field: "slug", message: "Đường dẫn này đã được dùng cho cụm sân khác" }],
      banner: null,
    });
  });

  it.each([
    ["COURT_NAME_TAKEN", "name"],
    ["COURT_HAS_BOOKINGS", "sportId"],
    ["INVALID_SPORT", "sportId"],
    ["SPORT_INACTIVE", "sportId"],
  ])("%s → ô %s", (code, field) => {
    const result = courtForm(new ApiError(409, code, "x"));
    expect(result.banner).toBeNull();
    expect(result.fieldErrors).toEqual([{ field, message: COURT_ERROR_MESSAGES[code] }]);
  });

  it("SPORT_NAME_TAKEN → ô tên", () => {
    expect(sportForm(new ApiError(409, "SPORT_NAME_TAKEN", "x")).fieldErrors).toEqual([
      { field: "name", message: "Môn này đã có" },
    ]);
  });

  it("400 BAD_REQUEST: câu của API gắn vào từng ô", () => {
    const error = new ApiError(400, "BAD_REQUEST", "x", [
      { field: "name", message: "Vui lòng nhập tên cụm sân" },
      { field: "closeTime", message: "Giờ đóng cửa phải sau giờ mở cửa" },
    ]);
    expect(venueForm(error).fieldErrors).toEqual([
      { field: "name", message: "Vui lòng nhập tên cụm sân" },
      { field: "closeTime", message: "Giờ đóng cửa phải sau giờ mở cửa" },
    ]);
  });

  it("400 BAD_REQUEST: ô không có trên form bị bỏ, ô có trên form vẫn nhận lỗi", () => {
    const error = new ApiError(400, "BAD_REQUEST", "x", [
      { field: "unknown", message: "y" },
      { field: "slug", message: "Đường dẫn chỉ gồm chữ thường, số và dấu gạch ngang" },
    ]);
    expect(venueForm(error)).toEqual({
      fieldErrors: [
        { field: "slug", message: "Đường dẫn chỉ gồm chữ thường, số và dấu gạch ngang" },
      ],
      banner: null,
    });
  });

  it("409 HOURS_CONFLICT_BOOKINGS (details { count }) → thông báo chung, không gắn vào ô", () => {
    const result = venueForm(new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x", { count: 2 }));
    expect(result.fieldErrors).toEqual([]);
    expect(result.banner).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("mã ngoài danh sách cho phép: details dạng ô không được đưa lên giao diện (L3)", () => {
    const error = new ApiError(409, "SLUG_TAKEN", "x", [{ field: "name", message: "<lạ>" }]);
    expect(venueForm(error)).toEqual({
      fieldErrors: [{ field: "slug", message: "Đường dẫn này đã được dùng cho cụm sân khác" }],
      banner: null,
    });
    const unknown = new ApiError(500, "INTERNAL_ERROR", "x", [{ field: "name", message: "stack" }]);
    expect(venueForm(unknown)).toEqual({
      fieldErrors: [],
      banner: "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
    });
  });

  it("503 SERVER_BUSY → câu chung tiếng Việt", () => {
    expect(venueForm(new ApiError(503, "SERVER_BUSY", "x")).banner).toBe(
      "Hệ thống đang bận, vui lòng thử lại",
    );
  });

  it("lỗi không gắn được vào ô → thông báo chung", () => {
    expect(courtForm(new ApiError(404, "VENUE_NOT_FOUND", "x")).banner).toBe(
      "Không tìm thấy cụm sân",
    );
    expect(sportForm(new ApiError(0, NETWORK_ERROR, "x")).banner).toMatch(/kết nối/);
  });
});

describe("isHoursConflict (Q-QA-09)", () => {
  it("409 HOURS_CONFLICT_BOOKINGS có details.count → true", () => {
    const error = new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x", { count: 3 });
    expect(isHoursConflict(error)).toBe(true);
    if (isHoursConflict(error)) expect(error.details.count).toBe(3);
  });

  it.each([
    ["mã khác", new ApiError(409, "SLUG_TAKEN", "x", { count: 3 })],
    ["details dạng mảng của 400", new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x", [])],
    ["thiếu details", new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x")],
    ["count không phải số", new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x", { count: "3" })],
    ["count = 0", new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x", { count: 0 })],
    ["không phải ApiError", new Error("HOURS_CONFLICT_BOOKINGS")],
  ])("%s → false", (_, error) => {
    expect(isHoursConflict(error)).toBe(false);
  });

  it("câu trong hộp thoại xác nhận (TC-215)", () => {
    expect(hoursConflictMessage(1)).toBe(
      "Có 1 đơn sắp tới nằm ngoài giờ mở cửa mới. Các đơn này vẫn giữ nguyên. Vẫn lưu?",
    );
  });
});

describe("isUnauthenticated (TC-223)", () => {
  it("UNAUTHORIZED, SESSION_EXPIRED → true; FORBIDDEN, lỗi khác → false", () => {
    expect(isUnauthenticated(new ApiError(401, "UNAUTHORIZED", "x"))).toBe(true);
    expect(isUnauthenticated(new ApiError(401, "SESSION_EXPIRED", "x"))).toBe(true);
    expect(isUnauthenticated(new ApiError(403, "FORBIDDEN", "x"))).toBe(false);
    expect(isUnauthenticated(new Error("x"))).toBe(false);
  });
});
