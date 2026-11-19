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
      mode: "once",
      weeks: 4,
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
        mode: "once",
        weeks: 4,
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
        mode: "once",
        weeks: 4,
      }),
    ).toBe("?courtId=5&date=2026-11-12&duration=60");
  });

  // recurring TC-100 (design 4.1, Q18)
  it("định kỳ: ghi mode + weeks; về Một lần: xoá cả hai", () => {
    const base = { courtId: 5, date: TODAY, start: null, duration: 60 };
    const on = bookingSearch("?courtId=5", { ...base, mode: "recurring", weeks: 8 });
    expect(on).toBe("?courtId=5&date=2026-11-12&duration=60&mode=recurring&weeks=8");
    expect(bookingSearch(on, { ...base, mode: "once", weeks: 8 })).toBe(
      "?courtId=5&date=2026-11-12&duration=60",
    );
  });
});

describe("mode / weeks (recurring TC-100)", () => {
  it.each(["", "mode=once", "mode=RECURRING", "mode=abc", "mode=", "mode=recurring&mode=once"])(
    "%s → Một lần",
    (query) => {
      expect(parse(query).mode).toBe("once");
    },
  );

  it.each([
    ["2", 2],
    ["8", 8],
    ["12", 12],
    ["1", 4],
    ["13", 4],
    ["2.5", 4],
    ["abc", 4],
    ["", 4],
  ])("weeks=%s → %i", (weeks, expected) => {
    const selection = parse(`mode=recurring&weeks=${weeks}`);
    expect(selection.mode).toBe("recurring");
    expect(selection.weeks).toBe(expected);
  });

  it("weeks lặp hoặc thiếu → 4; weeks bị bỏ qua khi Một lần", () => {
    expect(parse("mode=recurring&weeks=5&weeks=6").weeks).toBe(4);
    expect(parse("mode=recurring").weeks).toBe(4);
    expect(parse("weeks=8").weeks).toBe(4);
  });
});
