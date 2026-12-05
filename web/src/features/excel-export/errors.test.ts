import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR } from "@/lib/api";
import { EXPORT_INTERRUPTED } from "./download";
import {
  EXPORT_BAD_REQUEST_MESSAGE,
  EXPORT_FALLBACK_MESSAGE,
  EXPORT_IN_PROGRESS_MESSAGE,
  EXPORT_RATE_LIMIT_MESSAGE,
  EXPORT_TOO_LARGE_MESSAGE,
  exportErrorMessage,
} from "./errors";

// excel-export TC-L15 (BR-12, AC-05.5): bảng error.code → câu tiếng Việt, không lộ mã HTTP.

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "message của API (không hiện)", details);

describe("exportErrorMessage", () => {
  it.each<[ApiError, string]>([
    [err(403, "FORBIDDEN"), "Bạn không có quyền xuất báo cáo"],
    [err(404, "VENUE_NOT_FOUND"), "Không tìm thấy cụm sân"],
    [err(422, "EXPORT_TOO_LARGE"), EXPORT_TOO_LARGE_MESSAGE],
    [err(429, "TOO_MANY_REQUESTS"), EXPORT_RATE_LIMIT_MESSAGE],
    [err(429, "EXPORT_IN_PROGRESS"), EXPORT_IN_PROGRESS_MESSAGE],
    [err(503, "SERVER_BUSY"), "Hệ thống đang bận, vui lòng thử lại"],
    [err(0, EXPORT_INTERRUPTED), "Xuất file bị gián đoạn, vui lòng thử lại"],
    [err(0, NETWORK_ERROR), EXPORT_FALLBACK_MESSAGE],
    [err(502, INVALID_RESPONSE), EXPORT_FALLBACK_MESSAGE],
    [err(500, "INTERNAL_ERROR"), EXPORT_FALLBACK_MESSAGE],
    [err(418, "MA_LA"), EXPORT_FALLBACK_MESSAGE],
  ])("%s", (error, expected) => {
    expect(exportErrorMessage(error)).toBe(expected);
  });

  it("lỗi không phải ApiError → câu chung", () => {
    expect(exportErrorMessage(new Error("boom"))).toBe(EXPORT_FALLBACK_MESSAGE);
    expect(exportErrorMessage(undefined)).toBe(EXPORT_FALLBACK_MESSAGE);
  });

  it("BAD_REQUEST: câu của ô đầu tiên API báo, không có thì câu chung", () => {
    const details = [{ field: "to", message: "Chỉ xuất tối đa 92 ngày một lần" }];
    expect(exportErrorMessage(err(400, "BAD_REQUEST", details))).toBe(
      "Chỉ xuất tối đa 92 ngày một lần",
    );
    expect(exportErrorMessage(err(400, "BAD_REQUEST"))).toBe(EXPORT_BAD_REQUEST_MESSAGE);
  });

  it("không câu nào chứa mã HTTP hay chữ kỹ thuật", () => {
    const codes = [
      "FORBIDDEN",
      "VENUE_NOT_FOUND",
      "EXPORT_TOO_LARGE",
      "TOO_MANY_REQUESTS",
      "EXPORT_IN_PROGRESS",
      "SERVER_BUSY",
      EXPORT_INTERRUPTED,
      NETWORK_ERROR,
      INVALID_RESPONSE,
      "INTERNAL_ERROR",
      "MA_LA",
    ];
    for (const code of codes) {
      for (const status of [0, 403, 404, 422, 429, 500, 503]) {
        const text = exportErrorMessage(err(status, code));
        expect(text, `${status} ${code}`).not.toMatch(/\b(400|401|403|404|422|429|500|502|503)\b/);
        expect(text).not.toMatch(/ApiError|fetch|HTTP|JSON|undefined|null/i);
      }
    }
  });
});
