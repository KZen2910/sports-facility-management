import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  BOOKING_FALLBACK_MESSAGE,
  NOT_FOUND_MESSAGE,
  alertTone,
  alreadyBookedBooking,
  bookingErrorMessage,
  isAuthError,
  isRetryableError,
  priceChangedDetails,
} from "./errors";

// booking TC-120 (design 2.3): câu theo error.code, không lộ mã HTTP / tên mã.

const NBSP = " ";
const err = (status: number, code: string, message = "msg", details?: unknown) =>
  new ApiError(status, code, message, details);

const TABLE: Array<[number, string, string]> = [
  [400, "BAD_REQUEST", BOOKING_FALLBACK_MESSAGE],
  [403, "FORBIDDEN", "Chỉ tài khoản khách hàng được đặt sân"],
  [404, "NOT_FOUND", NOT_FOUND_MESSAGE],
  [404, "COURT_NOT_FOUND", NOT_FOUND_MESSAGE],
  [409, "BOOKING_CONFLICT", "Khung giờ này đã có người đặt, vui lòng chọn giờ khác"],
  [409, "ALREADY_BOOKED", "Bạn đã đặt khung giờ này rồi"],
  [422, "INVALID_DURATION", "Mỗi lần đặt từ 1 đến 4 giờ"],
  [422, "PAST_TIME", "Không thể đặt khung giờ đã qua"],
  [422, "OUT_OF_BOOKING_WINDOW", "Chỉ đặt được từ hôm nay đến 13 ngày tới"],
  [422, "COURT_UNAVAILABLE", "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác"],
  [422, "NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này"],
  [422, "BOOKING_LIMIT_REACHED", "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi"],
  [429, "TOO_MANY_REQUESTS", "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"],
  [503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại sau ít giây"],
  [500, "INTERNAL_ERROR", BOOKING_FALLBACK_MESSAGE],
  [0, "NETWORK_ERROR", BOOKING_FALLBACK_MESSAGE],
  [418, "MA_LA", BOOKING_FALLBACK_MESSAGE],
];

describe("bookingErrorMessage", () => {
  it.each(TABLE)("%i %s → câu đúng bảng 2.3", (status, code, expected) => {
    const message = bookingErrorMessage(err(status, code));
    expect(message).toBe(expected);
    expect(message).not.toMatch(/\d{3}|[A-Z]{3,}_/);
  });

  it("PRICE_CHANGED ghép giá mới từ details.totalPrice, không dùng message API", () => {
    const e = err(409, "PRICE_CHANGED", "Giá sân vừa thay đổi, vui lòng xác nhận lại", {
      totalPrice: "350000",
      breakdown: [],
    });
    expect(bookingErrorMessage(e)).toBe(
      `Giá sân vừa thay đổi, tổng mới là 350.000${NBSP}₫. Vui lòng xác nhận lại`,
    );
    expect(alertTone(e)).toBe("warning");
  });

  it("OUTSIDE_OPENING_HOURS dùng message của API (có giờ mở cửa thật)", () => {
    const message = "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 23:00)";
    expect(bookingErrorMessage(err(422, "OUTSIDE_OPENING_HOURS", message))).toBe(message);
  });

  it("401 → không câu, là lỗi phiên (chuyển /login)", () => {
    for (const code of ["UNAUTHORIZED", "SESSION_EXPIRED"]) {
      expect(isAuthError(err(401, code))).toBe(true);
      expect(bookingErrorMessage(err(401, code))).toBe("");
    }
    expect(isAuthError(err(403, "FORBIDDEN"))).toBe(false);
  });

  it("lỗi không phải ApiError → câu mặc định", () => {
    expect(bookingErrorMessage(new Error("x"))).toBe(BOOKING_FALLBACK_MESSAGE);
  });
});

describe("isRetryableError [Q-QA-08]", () => {
  it("mạng / 5xx / 429 → có Thử lại", () => {
    expect(isRetryableError(err(0, "NETWORK_ERROR"))).toBe(true);
    expect(isRetryableError(err(500, "INTERNAL_ERROR"))).toBe(true);
    expect(isRetryableError(err(502, "INVALID_RESPONSE"))).toBe(true);
    expect(isRetryableError(err(429, "TOO_MANY_REQUESTS"))).toBe(true);
    expect(isRetryableError(err(503, "SERVER_BUSY"))).toBe(true);
  });

  it("lỗi nghiệp vụ → không Thử lại", () => {
    for (const code of [
      "NO_PRICE_RULE",
      "PAST_TIME",
      "OUT_OF_BOOKING_WINDOW",
      "INVALID_DURATION",
      "COURT_UNAVAILABLE",
      "OUTSIDE_OPENING_HOURS",
    ]) {
      expect(isRetryableError(err(422, code))).toBe(false);
    }
    expect(isRetryableError(err(404, "NOT_FOUND"))).toBe(false);
  });
});

describe("alreadyBookedBooking", () => {
  const booking = {
    id: 128,
    courtId: 5,
    startAt: "2026-11-12T11:00:00.000Z",
    endAt: "2026-11-12T12:00:00.000Z",
    totalPrice: "300000",
    status: "CONFIRMED",
    court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
    venue: { id: 1, slug: "sao-mai", name: "CLB", address: "x" },
  };

  it("lấy đơn trong details.booking", () => {
    const e = err(409, "ALREADY_BOOKED", "m", { booking });
    expect(alreadyBookedBooking(e)?.id).toBe(128);
    expect(alertTone(e)).toBe("neutral");
  });

  it("sai dạng / mã khác → null", () => {
    expect(alreadyBookedBooking(err(409, "ALREADY_BOOKED", "m", {}))).toBeNull();
    expect(alreadyBookedBooking(err(409, "BOOKING_CONFLICT", "m", { booking }))).toBeNull();
    expect(alertTone(err(409, "BOOKING_CONFLICT"))).toBe("destructive");
  });
});

describe("details kiểm bằng Zod (gợi ý 11)", () => {
  const booking = {
    id: 128,
    courtId: 5,
    startAt: "2026-11-12T11:00:00.000Z",
    endAt: "2026-11-12T12:00:00.000Z",
    totalPrice: "300000",
    status: "CONFIRMED",
    court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
    venue: { id: 1, slug: "sao-mai", name: "CLB", address: "x" },
  };

  it("ALREADY_BOOKED: thiếu / sai kiểu trường lồng nhau → null (không ép kiểu)", () => {
    const bad = [
      { ...booking, court: { id: 5, name: "Sân 1" } },
      { ...booking, venue: { ...booking.venue, slug: 3 } },
      { ...booking, status: "LOST" },
      { ...booking, totalPrice: "3e5" },
    ];
    for (const b of bad) {
      expect(alreadyBookedBooking(err(409, "ALREADY_BOOKED", "m", { booking: b }))).toBeNull();
    }
  });

  it("PRICE_CHANGED: breakdown hợp lệ giữ nguyên, sai dạng → [] nhưng vẫn có tổng mới", () => {
    const item = { start: "18:00", end: "19:00", pricePerHour: "350000", amount: "350000" };
    expect(
      priceChangedDetails(
        err(409, "PRICE_CHANGED", "m", { totalPrice: "350000", breakdown: [item] }),
      ),
    ).toEqual({ totalPrice: "350000", breakdown: [item] });
    expect(
      priceChangedDetails(
        err(409, "PRICE_CHANGED", "m", { totalPrice: "350000", breakdown: [{ start: 1 }] }),
      ),
    ).toEqual({ totalPrice: "350000", breakdown: [] });
    expect(priceChangedDetails(err(409, "PRICE_CHANGED", "m", { totalPrice: 350000 }))).toBeNull();
    expect(priceChangedDetails(err(409, "BOOKING_CONFLICT", "m", { totalPrice: "1" }))).toBeNull();
  });
});
