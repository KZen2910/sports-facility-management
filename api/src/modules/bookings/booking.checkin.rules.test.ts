import { afterEach, describe, expect, it } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import type { AppError } from "../../lib/errors";
import {
  CHECK_IN_OPENS_BEFORE_MINUTES,
  checkInWindow,
  classifyCheckInFailure,
  latestCheckInStart,
} from "./booking.checkin.rules";

// staff-schedule TC-070 (design 2.2): cửa sổ check-in và phân loại lỗi theo thứ tự BR-08.
// D101 = 18:00–19:30 VN 19/11/2026; N0 = 17:45 VN.

const START = new Date("2026-11-19T11:00:00.000Z");
const END = new Date("2026-11-19T12:30:00.000Z");
const OPENS = new Date("2026-11-19T10:30:00.000Z");
const N0 = new Date("2026-11-19T10:45:00.000Z");
const ms = (d: Date, delta: number) => new Date(d.getTime() + delta);
const { PENDING, CONFIRMED, CHECKED_IN, CANCELLED } = BookingStatus;

const errOf = (e: AppError) => ({
  status: e.status,
  code: e.code,
  message: e.message,
  details: e.details,
});
const classify = (status: BookingStatus, now: Date, startAt = START, endAt = END) =>
  classifyCheckInFailure({ status, startAt, endAt }, now);

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

describe("staff-schedule TC-070: hằng số và cửa sổ", () => {
  it("mở 30 phút trước giờ chơi", () => {
    expect(CHECK_IN_OPENS_BEFORE_MINUTES).toBe(30);
  });

  it.each(["UTC", "America/New_York", "Asia/Ho_Chi_Minh"])(
    "checkInWindow / latestCheckInStart (TZ=%s)",
    (tz) => {
      process.env["TZ"] = tz;
      expect(checkInWindow(START, END)).toEqual({ opensAt: OPENS, closesAt: END });
      expect(latestCheckInStart(N0)).toEqual(new Date("2026-11-19T11:15:00.000Z"));
    },
  );
});

describe("staff-schedule TC-070: classifyCheckInFailure theo thứ tự BR-08", () => {
  it("không có dòng → 404 NOT_FOUND", () => {
    expect(errOf(classifyCheckInFailure(null, N0).error)).toMatchObject({
      status: 404,
      code: "NOT_FOUND",
      message: "Không tìm thấy đơn",
    });
  });

  it("CHECKED_IN → 409, CANCELLED → 409, PENDING → 422", () => {
    expect(errOf(classify(CHECKED_IN, N0).error)).toMatchObject({
      status: 409,
      code: "BOOKING_ALREADY_CHECKED_IN",
      message: "Đơn này đã được check-in",
    });
    expect(errOf(classify(CANCELLED, N0).error)).toMatchObject({
      status: 409,
      code: "BOOKING_ALREADY_CANCELLED",
      message: "Đơn này đã bị huỷ",
    });
    expect(errOf(classify(PENDING, N0).error)).toMatchObject({
      status: 422,
      code: "BOOKING_NOT_CHECKINABLE",
      message: "Đơn này chưa thể check-in",
    });
  });

  it("biên mili giây: opensAt − 1 ms → TOO_EARLY kèm details.opensAt; endAt → TOO_LATE", () => {
    const early = classify(CONFIRMED, ms(OPENS, -1));
    expect(early.unclassified).toBe(false);
    expect(errOf(early.error)).toEqual({
      status: 422,
      code: "CHECK_IN_TOO_EARLY",
      message: "Chưa tới giờ check-in",
      details: { opensAt: "2026-11-19T10:30:00.000Z" },
    });
    const late = classify(CONFIRMED, END);
    expect(errOf(late.error)).toMatchObject({
      status: 422,
      code: "CHECK_IN_TOO_LATE",
      message: "Đơn đã kết thúc, không thể check-in",
    });
    expect(classify(CONFIRMED, ms(END, 60_000)).error.code).toBe("CHECK_IN_TOO_LATE");
  });

  it("CONFIRMED trong cửa sổ (opensAt, endAt − 1 ms) → nhánh không phân loại được", () => {
    for (const now of [OPENS, ms(END, -1), N0]) {
      const f = classify(CONFIRMED, now);
      expect(f.unclassified).toBe(true);
      expect(f.error.status).toBe(409);
      expect(f.error.code).toBe("BOOKING_ALREADY_CHECKED_IN");
    }
  });

  it("trạng thái thắng thời gian", () => {
    expect(classify(CHECKED_IN, ms(END, 1)).error.code).toBe("BOOKING_ALREADY_CHECKED_IN");
    expect(classify(CANCELLED, ms(OPENS, -1)).error.code).toBe("BOOKING_ALREADY_CANCELLED");
    expect(classify(PENDING, ms(OPENS, -1)).error.code).toBe("BOOKING_NOT_CHECKINABLE");
    expect(classify(PENDING, END).error.code).toBe("BOOKING_NOT_CHECKINABLE");
  });

  it("đơn ngày mai → TOO_EARLY với opensAt của ngày mai", () => {
    const f = classify(
      CONFIRMED,
      N0,
      new Date("2026-11-20T11:00:00.000Z"),
      new Date("2026-11-20T12:30:00.000Z"),
    );
    expect(f.error.details).toEqual({ opensAt: "2026-11-20T10:30:00.000Z" });
  });
});
