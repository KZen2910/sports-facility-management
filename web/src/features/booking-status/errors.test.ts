import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  UNDO_CONFLICT_MESSAGE,
  UNDO_FALLBACK_MESSAGE,
  UNDO_NOT_AVAILABLE_MESSAGE,
  isAuthError,
  isStaleUndoError,
  undoErrorMessage,
} from "./errors";

// ux-power TC-117, TC-128 (AC-03.4, AC-03.5, AC-05.3, AC-05.4): thông báo hoàn tác theo error.code,
// bảng 2.2 của design. Không câu nào chứa mã HTTP hay tên mã.

const err = (status: number, code: string) => new ApiError(status, code, "server");

describe("TC-117 / TC-128 undoErrorMessage", () => {
  it.each([
    [422, "UNDO_NOT_AVAILABLE", "Không thể hoàn tác thao tác này nữa"],
    [409, "BOOKING_CONFLICT", "Không hoàn tác được: khung giờ này vừa có người đặt"],
    [422, "BOOKING_LIMIT_REACHED", "Bạn đã có 10 đơn sắp tới, không thể hoàn tác"],
    [422, "RECURRING_LIMIT_REACHED", "Bạn đã có 3 lịch định kỳ đang hoạt động, không thể hoàn tác"],
    [
      422,
      "RECURRING_VENUE_LIMIT_REACHED",
      "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, không thể hoàn tác",
    ],
    [503, "SERVER_BUSY", "Không hoàn tác được, vui lòng thử lại"],
    [404, "NOT_FOUND", "Không tìm thấy đơn"],
    [500, "INTERNAL_ERROR", UNDO_FALLBACK_MESSAGE],
    [0, "NETWORK_ERROR", UNDO_FALLBACK_MESSAGE],
    [418, "MA_LA", UNDO_FALLBACK_MESSAGE],
  ])("%s %s → '%s'", (status, code, message) => {
    expect(undoErrorMessage(err(status, code))).toBe(message);
  });

  it("lỗi không phải ApiError → câu chung; không câu nào chứa mã HTTP", () => {
    expect(undoErrorMessage(new Error("boom"))).toBe(UNDO_FALLBACK_MESSAGE);
    for (const code of ["UNDO_NOT_AVAILABLE", "BOOKING_CONFLICT", "SERVER_BUSY", "FORBIDDEN"]) {
      expect(undoErrorMessage(err(422, code))).not.toMatch(/\b(40\d|42\d|50\d)\b/);
    }
    expect(UNDO_NOT_AVAILABLE_MESSAGE).toBe("Không thể hoàn tác thao tác này nữa");
    expect(UNDO_CONFLICT_MESSAGE).toContain("khung giờ này");
  });

  it("401 UNAUTHORIZED / SESSION_EXPIRED là lỗi phiên (chuyển /login)", () => {
    expect(isAuthError(err(401, "SESSION_EXPIRED"))).toBe(true);
    expect(isAuthError(err(401, "UNAUTHORIZED"))).toBe(true);
    expect(isAuthError(err(422, "UNDO_NOT_AVAILABLE"))).toBe(false);
  });

  it("409 / 422 / 404 báo đơn đã khác → tải lại; 503 và mạng thì không", () => {
    for (const code of [
      "UNDO_NOT_AVAILABLE",
      "BOOKING_CONFLICT",
      "BOOKING_LIMIT_REACHED",
      "NOT_FOUND",
    ]) {
      expect(isStaleUndoError(err(422, code))).toBe(true);
    }
    expect(isStaleUndoError(err(503, "SERVER_BUSY"))).toBe(false);
    expect(isStaleUndoError(err(0, "NETWORK_ERROR"))).toBe(false);
  });
});
