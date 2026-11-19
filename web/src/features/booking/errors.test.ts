import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  BOOKING_FALLBACK_MESSAGE,
  NOT_FOUND_MESSAGE,
  alertTone,
  alreadyBookedBooking,
  alreadyBookedRecurring,
  bookingErrorMessage,
  conflictDatesOf,
  isAuthError,
  isRetryableError,
  LIMIT_LINK_CODES,
  priceChangedDetails,
  recurringErrorMessage,
  RECURRING_FALLBACK_MESSAGE,
  SERIES_LOCK_CODES,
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

// recurring TC-101 (bắt buộc, design 4.4)
describe("recurringErrorMessage", () => {
  it.each([
    [
      "1 ngày",
      ["2026-12-01"],
      "Có 1 buổi đã có người đặt: Thứ Ba 01/12/2026. Chưa có buổi nào được đặt",
    ],
    [
      "3 ngày",
      ["2026-12-01", "2026-12-08", "2026-12-15"],
      "Có 3 buổi đã có người đặt: Thứ Ba 01/12/2026, Thứ Ba 08/12/2026, Thứ Ba 15/12/2026. Chưa có buổi nào được đặt",
    ],
  ])("BOOKING_CONFLICT %s", (_name, conflictDates, expected) => {
    expect(recurringErrorMessage(err(409, "BOOKING_CONFLICT", "x", { conflictDates }))).toBe(
      expected,
    );
  });

  it.each([[undefined], [{ conflictDates: "2026-12-01" }], [{ conflictDates: ["01/12/2026"] }]])(
    "BOOKING_CONFLICT details sai dạng %j → câu chung",
    (details) => {
      const error = err(409, "BOOKING_CONFLICT", "x", details);
      expect(conflictDatesOf(error)).toEqual([]);
      expect(recurringErrorMessage(error)).toBe(
        "Có buổi đã có người đặt, chưa có buổi nào được đặt",
      );
    },
  );

  it.each<[number, string, string]>([
    [409, "ALREADY_BOOKED", "Bạn đã đặt chuỗi này rồi"],
    [
      422,
      "RECURRING_LIMIT_REACHED",
      "Bạn đã có 3 chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm",
    ],
    [
      422,
      "RECURRING_VENUE_LIMIT_REACHED",
      "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm",
    ],
    [
      422,
      "RECURRING_DAILY_LIMIT_REACHED",
      "Bạn đã tạo 5 chuỗi định kỳ trong 24 giờ qua, vui lòng thử lại sau",
    ],
    [422, "OUT_OF_BOOKING_WINDOW", "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới"],
    [422, "PAST_TIME", "Không thể đặt khung giờ đã qua"],
    [422, "NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này"],
    [429, "TOO_MANY_REQUESTS", "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"],
    [503, "SERVER_BUSY", RECURRING_FALLBACK_MESSAGE],
    [500, "INTERNAL_ERROR", RECURRING_FALLBACK_MESSAGE],
    [0, "NETWORK_ERROR", RECURRING_FALLBACK_MESSAGE],
    [418, "MA_LA", RECURRING_FALLBACK_MESSAGE],
  ])("%i %s", (status, code, expected) => {
    expect(recurringErrorMessage(err(status, code))).toBe(expected);
  });

  it("PRICE_CHANGED có tổng mới; BAD_REQUEST số tuần; 401 rỗng; lỗi lạ", () => {
    expect(recurringErrorMessage(err(409, "PRICE_CHANGED", "x", { totalPrice: "4000000" }))).toBe(
      `Giá sân vừa thay đổi, tổng mới là 4.000.000${NBSP}₫. Vui lòng xác nhận lại`,
    );
    expect(
      recurringErrorMessage(
        err(400, "BAD_REQUEST", "x", [{ field: "weeks", message: "Số tuần từ 2 đến 12" }]),
      ),
    ).toBe("Số tuần từ 2 đến 12");
    expect(recurringErrorMessage(err(400, "BAD_REQUEST"))).toBe(RECURRING_FALLBACK_MESSAGE);
    expect(recurringErrorMessage(err(401, "SESSION_EXPIRED"))).toBe("");
    expect(recurringErrorMessage(new Error("boom"))).toBe(RECURRING_FALLBACK_MESSAGE);
  });
});

describe("mã giới hạn chuỗi (C-1)", () => {
  it("3 mã giới hạn khoá nút và không có Thử lại; giới hạn 24 giờ không có link Đơn của tôi", () => {
    for (const code of [
      "RECURRING_LIMIT_REACHED",
      "RECURRING_VENUE_LIMIT_REACHED",
      "RECURRING_DAILY_LIMIT_REACHED",
    ]) {
      expect(SERIES_LOCK_CODES.has(code)).toBe(true);
      expect(isRetryableError(err(422, code))).toBe(false);
    }
    expect(LIMIT_LINK_CODES.has("RECURRING_VENUE_LIMIT_REACHED")).toBe(true);
    expect(LIMIT_LINK_CODES.has("RECURRING_DAILY_LIMIT_REACHED")).toBe(false);
  });
});

describe("alreadyBookedRecurring", () => {
  const recurring = {
    id: 12,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    startDate: "2026-11-17",
    endDate: "2026-11-24",
    weeks: 2,
    status: "ACTIVE",
    totalPrice: "900000",
    court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
    venue: { id: 1, slug: "sao-mai", name: "Sao Mai", address: "x", isActive: true },
    sessions: [],
    cancellableCount: 2,
  };

  it("đúng dạng → chuỗi; sai dạng hoặc mã khác → null", () => {
    expect(alreadyBookedRecurring(err(409, "ALREADY_BOOKED", "x", { recurring }))?.id).toBe(12);
    expect(
      alreadyBookedRecurring(err(409, "ALREADY_BOOKED", "x", { recurring: { id: 12 } })),
    ).toBeNull();
    expect(alreadyBookedRecurring(err(409, "BOOKING_CONFLICT", "x", { recurring }))).toBeNull();
  });
});
