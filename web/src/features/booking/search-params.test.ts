import { describe, expect, it } from "vitest";
import { bookingSearch, parseBookingParams } from "./search-params";

// booking TC-121 (design 4.1): lọc mềm, không ném lỗi.

const TODAY = "2026-11-12";
const parse = (query: string) => parseBookingParams(new URLSearchParams(query), TODAY);

describe("parseBookingParams", () => {
  it("tham số đúng giữ nguyên", () => {
    expect(parse("courtId=5&date=2026-11-13&start=18:00&duration=90")).toEqual({
      courtId: 5,
      date: "2026-11-13",
      start: "18:00",
      duration: 90,
    });
  });

  it.each([
    "",
    "courtId=",
    "courtId=abc",
    "courtId=0",
    "courtId=-5",
    "courtId=1.5",
    "courtId=2147483648",
    "courtId=1&courtId=2",
  ])("courtId sai (%s) → null", (query) => {
    expect(parse(query).courtId).toBeNull();
  });

  it.each([
    ["2026-02-30", TODAY],
    ["2026-11-26", TODAY], // +14
    ["2026-11-25", "2026-11-25"], // +13
    ["2026-11-11", TODAY], // hôm qua
    ["12/11/2026", TODAY],
  ])("date %s → %s", (date, expected) => {
    expect(parse(`courtId=5&date=${encodeURIComponent(date)}`).date).toBe(expected);
  });

  it("thiếu date → hôm nay", () => {
    expect(parse("courtId=5").date).toBe(TODAY);
  });

  it.each([
    ["18:00", "18:00"],
    ["18:30", "18:30"],
    ["18:15", null],
    ["25:00", null],
    ["18:00:00", null],
    ["7:00", null],
  ])("start %s → %s", (start, expected) => {
    expect(parse(`start=${start}`).start).toBe(expected);
  });

  it.each([
    ["90", 90],
    ["240", 240],
    ["45", 60],
    ["75", 60],
    ["270", 60],
    ["abc", 60],
  ])("duration %s → %i", (duration, expected) => {
    expect(parse(`duration=${duration}`).duration).toBe(expected);
  });

  it("thiếu duration → 60", () => {
    expect(parse("courtId=5").duration).toBe(60);
  });
});

describe("bookingSearch", () => {
  it("ghi đủ 4 tham số, giữ tham số khác", () => {
    expect(
      bookingSearch("?utm=x&courtId=5", {
        courtId: 6,
        date: "2026-11-13",
        start: "18:00",
        duration: 90,
      }),
    ).toBe("?utm=x&courtId=6&date=2026-11-13&start=18:00&duration=90");
  });

  it("bỏ start khi chưa chọn giờ", () => {
    expect(
      bookingSearch("?courtId=5&start=18:00", {
        courtId: 5,
        date: TODAY,
        start: null,
        duration: 60,
      }),
    ).toBe("?courtId=5&date=2026-11-12&duration=60");
  });
});
