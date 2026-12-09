import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import { IMPORT_FALLBACK_MESSAGE, importErrorMessage, isRetryable } from "./errors";

// excel-import TC-K03: bảng error.code → câu tiếng Việt (design 3.7), không lộ mã HTTP / mã kỹ thuật.

const err = (status: number, code: string) => new ApiError(status, code, "message của API");

describe("importErrorMessage", () => {
  it.each<[ApiError, "preview" | "confirm", string]>([
    [err(403, "FORBIDDEN"), "preview", "Bạn không có quyền thực hiện thao tác này"],
    [
      err(403, "DEMO_ACCOUNT_READONLY"),
      "confirm",
      "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
    ],
    [err(404, "VENUE_NOT_FOUND"), "preview", "Không tìm thấy cụm sân"],
    [
      err(409, "IMPORT_STALE"),
      "confirm",
      "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa",
    ],
    [err(409, "IMPORT_IN_PROGRESS"), "confirm", "Đang nhập, vui lòng chờ"],
    [
      err(410, "IMPORT_PREVIEW_EXPIRED"),
      "confirm",
      "Bản xem trước đã hết hạn, vui lòng tải lại file",
    ],
    [err(413, "IMPORT_FILE_TOO_LARGE"), "preview", "File quá lớn (tối đa 1 MB)"],
    [err(415, "IMPORT_NOT_XLSX"), "preview", "Chỉ nhận file .xlsx theo mẫu"],
    [
      err(422, "IMPORT_UNREADABLE"),
      "preview",
      "Không đọc được file, vui lòng lưu lại bằng Excel rồi thử lại",
    ],
    [
      err(422, "IMPORT_TEMPLATE_MISMATCH"),
      "preview",
      "File không đúng mẫu, vui lòng tải file mẫu mới",
    ],
    [
      err(422, "IMPORT_TOO_MANY_ROWS"),
      "preview",
      "File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá)",
    ],
    [err(422, "IMPORT_EMPTY"), "preview", "File không có dữ liệu để nhập"],
    [
      err(429, "TOO_MANY_REQUESTS"),
      "preview",
      "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút",
    ],
    [err(429, "IMPORT_IN_PROGRESS"), "preview", "Đang đọc một file khác, vui lòng chờ"],
    [err(503, "SERVER_BUSY"), "confirm", "Máy chủ đang bận, vui lòng thử lại"],
    [err(500, "INTERNAL_ERROR"), "confirm", IMPORT_FALLBACK_MESSAGE],
    [err(0, NETWORK_ERROR), "confirm", IMPORT_FALLBACK_MESSAGE],
    [err(502, INVALID_RESPONSE), "preview", IMPORT_FALLBACK_MESSAGE],
    [err(418, "MA_LA"), "preview", IMPORT_FALLBACK_MESSAGE],
  ])("%s (%s)", (error, phase, expected) => {
    const message = importErrorMessage(error, phase);
    expect(message).toBe(expected);
    expect(message).not.toMatch(/IMPORT_|HTTP|fetch|Error|\b[45]\d\d\b/);
  });

  it("lỗi không phải ApiError → câu chung", () => {
    expect(importErrorMessage(new Error("x"), "confirm")).toBe(IMPORT_FALLBACK_MESSAGE);
  });

  it("chỉ lỗi hạ tầng mới cho bấm Thử lại", () => {
    expect(isRetryable(err(503, "SERVER_BUSY"))).toBe(true);
    expect(isRetryable(err(500, "INTERNAL_ERROR"))).toBe(true);
    expect(isRetryable(err(0, NETWORK_ERROR))).toBe(true);
    expect(isRetryable(err(403, "DEMO_ACCOUNT_READONLY"))).toBe(false);
    expect(isRetryable(err(409, "IMPORT_STALE"))).toBe(false);
  });
});
