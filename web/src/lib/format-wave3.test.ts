import { describe, expect, it } from "vitest";
import {
  EMPTY_VALUE,
  formatBookingCode,
  formatRangeFromCompact,
  formatShortDayDate,
  formatWeekdayShort,
} from "./format";

describe("formatShortDayDate", () => {
  it("thứ viết tắt + dd/MM", () => {
    expect(formatShortDayDate("2026-12-01")).toBe("T3 01/12");
    expect(formatShortDayDate("2026-11-29")).toBe("CN 29/11");
    expect(formatShortDayDate("2026-11-28")).toBe("T7 28/11");
  });
  it("sai định dạng hoặc ngày không tồn tại → —", () => {
    expect(formatShortDayDate("02/12/2026")).toBe(EMPTY_VALUE);
    expect(formatShortDayDate("2026-02-31")).toBe(EMPTY_VALUE);
  });
});

describe("formatWeekdayShort", () => {
  it("0 = CN … 6 = T7, ngoài khoảng → —", () => {
    expect(formatWeekdayShort(0)).toBe("CN");
    expect(formatWeekdayShort(2)).toBe("T3");
    expect(formatWeekdayShort(6)).toBe("T7");
    expect(formatWeekdayShort(9)).toBe(EMPTY_VALUE);
  });
});

describe("formatRangeFromCompact", () => {
  it("không khoảng trắng quanh gạch, giữ 24:00", () => {
    expect(formatRangeFromCompact("18:00", 90)).toBe("18:00–19:30");
    expect(formatRangeFromCompact("23:00", 60)).toBe("23:00–24:00");
    expect(formatRangeFromCompact("x", 60)).toBe(EMPTY_VALUE);
  });
});

describe("formatBookingCode", () => {
  it("đệm 6 chữ số, id dài hơn giữ nguyên", () => {
    expect(formatBookingCode(123)).toBe("#000123");
    expect(formatBookingCode(1)).toBe("#000001");
    expect(formatBookingCode(1234567)).toBe("#1234567");
  });
});
