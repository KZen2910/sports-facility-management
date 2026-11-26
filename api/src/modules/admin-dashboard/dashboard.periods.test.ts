import { describe, expect, it } from "vitest";
import { vietnamDateString } from "../../utils/time";
import {
  addMonthsToMonthStart,
  lastDayOfMonth,
  monthStartOf,
  occupancyRange,
  revenuePeriods,
  scanRange,
} from "./dashboard.periods";

// admin-dashboard TC-008..TC-010, TC-085, TC-086 (design 2.2): hàm ngày thuần, không phụ thuộc TZ
// máy (chạy thêm: TZ=America/New_York npx vitest run src/modules/admin-dashboard).

type Row = [string, string, string]; // key, from–to, prevFrom–prevTo
const table = (today: string): Row[] =>
  revenuePeriods(today).map((p) => [p.key, `${p.from}..${p.to}`, `${p.prevFrom}..${p.prevTo}`]);

describe("admin-dashboard TC-085: revenuePeriods theo bảng design 2.2", () => {
  it.each<[string, Row[]]>([
    [
      "2026-11-26", // Thứ Năm
      [
        ["today", "2026-11-26..2026-11-26", "2026-11-25..2026-11-25"],
        ["week", "2026-11-23..2026-11-29", "2026-11-16..2026-11-22"],
        ["month", "2026-11-01..2026-11-30", "2026-10-01..2026-10-31"],
      ],
    ],
    [
      "2026-11-23", // Thứ Hai → tuần bắt đầu chính nó
      [
        ["today", "2026-11-23..2026-11-23", "2026-11-22..2026-11-22"],
        ["week", "2026-11-23..2026-11-29", "2026-11-16..2026-11-22"],
        ["month", "2026-11-01..2026-11-30", "2026-10-01..2026-10-31"],
      ],
    ],
    [
      "2026-11-29", // Chủ Nhật → vẫn tuần 23/11 (không phải tuần bắt đầu Chủ Nhật)
      [
        ["today", "2026-11-29..2026-11-29", "2026-11-28..2026-11-28"],
        ["week", "2026-11-23..2026-11-29", "2026-11-16..2026-11-22"],
        ["month", "2026-11-01..2026-11-30", "2026-10-01..2026-10-31"],
      ],
    ],
    [
      "2026-11-30", // Thứ Hai, tuần vắt sang tháng 12
      [
        ["today", "2026-11-30..2026-11-30", "2026-11-29..2026-11-29"],
        ["week", "2026-11-30..2026-12-06", "2026-11-23..2026-11-29"],
        ["month", "2026-11-01..2026-11-30", "2026-10-01..2026-10-31"],
      ],
    ],
    [
      "2026-12-31",
      [
        ["today", "2026-12-31..2026-12-31", "2026-12-30..2026-12-30"],
        ["week", "2026-12-28..2027-01-03", "2026-12-21..2026-12-27"],
        ["month", "2026-12-01..2026-12-31", "2026-11-01..2026-11-30"],
      ],
    ],
    [
      "2027-01-01", // TC-008 giao năm
      [
        ["today", "2027-01-01..2027-01-01", "2026-12-31..2026-12-31"],
        ["week", "2026-12-28..2027-01-03", "2026-12-21..2026-12-27"],
        ["month", "2027-01-01..2027-01-31", "2026-12-01..2026-12-31"],
      ],
    ],
    [
      "2027-01-31",
      [
        ["today", "2027-01-31..2027-01-31", "2027-01-30..2027-01-30"],
        ["week", "2027-01-25..2027-01-31", "2027-01-18..2027-01-24"],
        ["month", "2027-01-01..2027-01-31", "2026-12-01..2026-12-31"],
      ],
    ],
    [
      "2027-03-31", // tháng trước 28 ngày
      [
        ["today", "2027-03-31..2027-03-31", "2027-03-30..2027-03-30"],
        ["week", "2027-03-29..2027-04-04", "2027-03-22..2027-03-28"],
        ["month", "2027-03-01..2027-03-31", "2027-02-01..2027-02-28"],
      ],
    ],
    [
      "2028-02-29", // năm nhuận
      [
        ["today", "2028-02-29..2028-02-29", "2028-02-28..2028-02-28"],
        ["week", "2028-02-28..2028-03-05", "2028-02-21..2028-02-27"],
        ["month", "2028-02-01..2028-02-29", "2028-01-01..2028-01-31"],
      ],
    ],
    [
      "2028-03-01",
      [
        ["today", "2028-03-01..2028-03-01", "2028-02-29..2028-02-29"],
        ["week", "2028-02-28..2028-03-05", "2028-02-21..2028-02-27"],
        ["month", "2028-03-01..2028-03-31", "2028-02-01..2028-02-29"],
      ],
    ],
  ])("%s", (today, expected) => {
    expect(table(today)).toEqual(expected);
  });
});

describe("admin-dashboard TC-009: tháng 2 và năm nhuận", () => {
  it.each([
    ["2027-03-15", "2027-02-01..2027-02-28"],
    ["2028-03-10", "2028-02-01..2028-02-29"],
    ["2027-02-28", "2027-01-01..2027-01-31"],
  ])("%s → tháng trước %s", (today, prev) => {
    const month = revenuePeriods(today)[2]!;
    expect(`${month.prevFrom}..${month.prevTo}`).toBe(prev);
  });

  it("2027-02-28 → tháng này 01/02 – 28/02", () => {
    const month = revenuePeriods("2027-02-28")[2]!;
    expect([month.from, month.to]).toEqual(["2027-02-01", "2027-02-28"]);
  });

  it("29/02/2028 23:59:59.999 VN vẫn là ngày 29/02", () => {
    expect(vietnamDateString(new Date("2028-02-29T16:59:59.999Z"))).toBe("2028-02-29");
    expect(revenuePeriods("2028-02-29")[0]?.from).toBe("2028-02-29");
  });
});

describe("admin-dashboard TC-010: biên 'bây giờ' ở nửa đêm VN", () => {
  it.each([
    ["2026-11-25T16:59:59.999Z", "2026-11-25", "2026-11-23"],
    ["2026-11-25T17:00:00.000Z", "2026-11-26", "2026-11-23"],
    ["2026-11-29T16:59:59.999Z", "2026-11-29", "2026-11-23"], // CN 23:59:59.999 VN
    ["2026-11-29T17:00:00.000Z", "2026-11-30", "2026-11-30"], // Thứ Hai 00:00 VN
  ])("now %s → hôm nay %s, tuần từ %s", (iso, today, week) => {
    const d = vietnamDateString(new Date(iso));
    expect(d).toBe(today);
    expect(revenuePeriods(d)[1]?.from).toBe(week);
  });
});

describe("admin-dashboard TC-085: hàm tháng", () => {
  it("monthStartOf, addMonthsToMonthStart, lastDayOfMonth", () => {
    expect(monthStartOf("2026-11-26")).toBe("2026-11-01");
    expect(addMonthsToMonthStart("2027-01-01", -1)).toBe("2026-12-01");
    expect(addMonthsToMonthStart("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonthsToMonthStart("2026-11-01", -13)).toBe("2025-10-01");
    expect(lastDayOfMonth("2027-02-01")).toBe("2027-02-28");
    expect(lastDayOfMonth("2028-02-01")).toBe("2028-02-29");
    expect(lastDayOfMonth("2026-12-01")).toBe("2026-12-31");
    expect(lastDayOfMonth("2026-04-01")).toBe("2026-04-30");
  });
});

describe("admin-dashboard TC-007: khoảng quét = [min(from), max(to)] của 6 kỳ", () => {
  it("hôm nay 26/11: 01/10 00:00 VN → 01/12 00:00 VN", () => {
    expect(scanRange(revenuePeriods("2026-11-26"))).toEqual({
      gte: new Date("2026-09-30T17:00:00.000Z"),
      lt: new Date("2026-11-30T17:00:00.000Z"),
    });
  });

  it("hôm nay 30/11 (tuần 30/11 – 06/12): quét tới hết 06/12, không dừng cuối tháng", () => {
    expect(scanRange(revenuePeriods("2026-11-30"))).toEqual({
      gte: new Date("2026-09-30T17:00:00.000Z"),
      lt: new Date("2026-12-06T17:00:00.000Z"),
    });
  });
});

describe("admin-dashboard TC-086: occupancyRange", () => {
  it.each([
    ["2026-11-26", 7, "2026-11-20"],
    ["2026-11-26", 30, "2026-10-28"],
    ["2027-01-03", 30, "2026-12-05"],
    ["2028-03-01", 7, "2028-02-24"],
  ])("%s, %i ngày → từ %s", (today, range, from) => {
    expect(occupancyRange(today, range)).toEqual({ from, to: today });
  });
});
