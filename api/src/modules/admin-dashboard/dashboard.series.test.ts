import { describe, expect, it } from "vitest";
import { dateList, revenuePeriods, seriesDates, seriesRange } from "./dashboard.periods";

// ui-polish đợt 2: hàm sinh danh sách ngày của `series` (thuần, không đọc DB)

describe("dateList", () => {
  it("liền nhau, tăng dần, gồm hai đầu; qua tháng và năm nhuận", () => {
    expect(dateList("2026-11-29", "2026-12-01")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
    ]);
    expect(dateList("2028-02-28", "2028-03-01")).toEqual([
      "2028-02-28",
      "2028-02-29",
      "2028-03-01",
    ]);
    expect(dateList("2026-12-31", "2027-01-01")).toEqual(["2026-12-31", "2027-01-01"]);
  });
  it("một ngày; from > to → rỗng", () => {
    expect(dateList("2026-11-26", "2026-11-26")).toEqual(["2026-11-26"]);
    expect(dateList("2026-11-27", "2026-11-26")).toEqual([]);
  });
});

describe("seriesDates theo kỳ", () => {
  const [today, week, month] = revenuePeriods("2026-11-26");
  it("today: 7 ngày today−6 … today", () => {
    const d = seriesDates(today);
    expect(d).toHaveLength(7);
    expect(d[0]).toBe("2026-11-20");
    expect(d[6]).toBe("2026-11-26");
  });
  it("week: Thứ Hai – Chủ Nhật; month: trọn tháng", () => {
    expect(seriesDates(week)).toHaveLength(7);
    expect(seriesDates(week)[0]).toBe("2026-11-23");
    expect(seriesDates(week)[6]).toBe("2026-11-29");
    expect(seriesDates(month)).toHaveLength(30);
    expect(seriesDates(revenuePeriods("2028-02-10")[2])).toHaveLength(29);
  });
  it("seriesRange phủ từ đầu tháng tới hết tuần vắt sang tháng sau", () => {
    const r = seriesRange(revenuePeriods("2026-11-30")); // tuần 30/11 – 06/12; tháng 01/11 – 30/11
    expect(r.gte.toISOString()).toBe("2026-10-31T17:00:00.000Z"); // 01/11 00:00 VN (đầu tháng, sớm hơn today−6)
    expect(r.lt.toISOString()).toBe("2026-12-06T17:00:00.000Z"); // hết 06/12 VN
  });
});
