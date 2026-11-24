import { afterAll, describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-messages";
import {
  CHECK_IN_FALLBACK_MESSAGE,
  SCHEDULE_ERROR_MESSAGES,
  checkInErrorOutcome,
  isVenueNotFound,
  tooEarlyMessage,
} from "./errors";

// staff-schedule TC-084 (bắt buộc, design 4.4): câu tiếng Việt + hành động theo từng error.code.

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "msg", details);

const ORIGINAL_TZ = process.env.TZ;
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe("TC-084 lịch: VENUE_NOT_FOUND", () => {
  it("câu không được phân công", () => {
    const e = err(404, "VENUE_NOT_FOUND");
    expect(isVenueNotFound(e)).toBe(true);
    expect(getErrorMessage(e, SCHEDULE_ERROR_MESSAGES)).toBe(
      "Bạn không được phân công ở cụm sân này",
    );
    expect(isVenueNotFound(err(404, "NOT_FOUND"))).toBe(false);
  });
});

describe("TC-084 check-in", () => {
  it("NOT_FOUND: đóng sheet, tải lại cụm + lịch", () => {
    expect(checkInErrorOutcome(err(404, "NOT_FOUND"))).toEqual({
      kind: "toast",
      message: "Không tìm thấy đơn hoặc bạn không còn được phân công ở cụm sân này",
      closeSheet: true,
      refetch: true,
      refetchVenues: true,
    });
  });

  it("đã check-in: đóng hộp, tải lại lịch, giữ sheet", () => {
    expect(checkInErrorOutcome(err(409, "BOOKING_ALREADY_CHECKED_IN"))).toMatchObject({
      kind: "toast",
      message: "Đơn này đã được check-in",
      closeSheet: false,
      refetch: true,
    });
  });

  it("đã huỷ: đóng sheet, tải lại lịch", () => {
    expect(checkInErrorOutcome(err(409, "BOOKING_ALREADY_CANCELLED"))).toMatchObject({
      message: "Đơn này đã bị huỷ",
      closeSheet: true,
      refetch: true,
    });
  });

  it("PENDING, TOO_LATE: tải lại lịch", () => {
    expect(checkInErrorOutcome(err(422, "BOOKING_NOT_CHECKINABLE"))).toMatchObject({
      message: "Đơn chưa xác nhận, chưa thể check-in",
      refetch: true,
    });
    expect(checkInErrorOutcome(err(422, "CHECK_IN_TOO_LATE"))).toMatchObject({
      message: "Đơn đã kết thúc, không thể check-in",
      refetch: true,
      closeSheet: false,
    });
  });

  it.each(["UTC", "America/New_York"])("TOO_EARLY: giờ VN của details.opensAt (TZ=%s)", (tz) => {
    process.env.TZ = tz;
    expect(
      checkInErrorOutcome(err(422, "CHECK_IN_TOO_EARLY", { opensAt: "2026-11-19T10:30:00.000Z" })),
    ).toMatchObject({
      kind: "toast",
      message: "Chỉ check-in được từ 17:30 (30 phút trước giờ chơi)",
      closeSheet: false,
      refetch: false,
    });
  });

  it("TOO_EARLY với details thiếu / sai dạng → câu chung, không crash", () => {
    for (const details of [undefined, { opensAt: 123 }, "abc", { opensAt: "hôm qua" }, null]) {
      expect(tooEarlyMessage(details)).toBe("Chưa tới giờ check-in");
    }
  });

  it("mạng / 5xx / 503 / 429 / mã lạ → giữ hộp mở, câu chung", () => {
    const cases = [
      new ApiError(0, NETWORK_ERROR, "x"),
      err(500, "INTERNAL_ERROR"),
      err(502, INVALID_RESPONSE),
      err(503, "SERVER_BUSY"),
      err(429, TOO_MANY_REQUESTS),
      err(418, "SOMETHING_NEW"),
      new Error("boom"),
      "lạ",
    ];
    for (const e of cases) {
      expect(checkInErrorOutcome(e)).toEqual({
        kind: "inline",
        message: CHECK_IN_FALLBACK_MESSAGE,
      });
    }
    expect(CHECK_IN_FALLBACK_MESSAGE).toBe("Không check-in được, vui lòng thử lại");
  });

  it("401 → đăng nhập lại; 403 → tải lại trang", () => {
    expect(checkInErrorOutcome(err(401, "UNAUTHORIZED"))).toEqual({ kind: "login" });
    expect(checkInErrorOutcome(err(401, "SESSION_EXPIRED"))).toEqual({ kind: "login" });
    expect(checkInErrorOutcome(err(403, "FORBIDDEN"))).toEqual({ kind: "forbidden" });
  });

  it("403 DEMO_ACCOUNT_READONLY (people H-1) → giữ hộp mở, câu demo, không tải lại trang", () => {
    expect(checkInErrorOutcome(err(403, "DEMO_ACCOUNT_READONLY"))).toEqual({
      kind: "inline",
      message: "Tài khoản demo không được check-in đơn này",
    });
  });

  it("không câu nào chứa mã HTTP hay tên mã", () => {
    const codes = [
      "NOT_FOUND",
      "BOOKING_ALREADY_CHECKED_IN",
      "BOOKING_ALREADY_CANCELLED",
      "BOOKING_NOT_CHECKINABLE",
      "CHECK_IN_TOO_EARLY",
      "CHECK_IN_TOO_LATE",
      "SERVER_BUSY",
      "DEMO_ACCOUNT_READONLY",
    ];
    for (const code of codes) {
      const outcome = checkInErrorOutcome(err(422, code));
      const message = "message" in outcome ? outcome.message : "";
      expect(message).not.toMatch(/\d{3}|[A-Z]{2,}_[A-Z]/);
    }
  });
});
