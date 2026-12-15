import { describe, expect, it } from "vitest";
import {
  autoGroup,
  buckets,
  daysBetween,
  monthsOverlapping,
  previousPeriod,
  weekdayCounts,
} from "./analytics.periods";

// admin-analytics TC-1108..TC-1115 (hàm thuần kỳ và độ chia, BR-04, BR-05, BR-11)

describe("TC-1108: autoGroup", () => {
  it.each([
    [1, "day"],
    [31, "day"],
    [32, "week"],
    [92, "week"],
    [93, "month"],
    [366, "month"],
  ] as const)("%i ngày → %s", (days, group) => {
    expect(autoGroup(days)).toBe(group);
  });
});

describe("TC-1109: buckets theo tuần của tháng 12/2026 (AC-02.1)", () => {
  const b = buckets("2026-12-01", "2026-12-31", "week");
  it("5 điểm đúng khoảng, key là Thứ Hai, partial ở đầu và cuối", () => {
    expect(b).toEqual([
      { key: "2026-11-30", from: "2026-12-01", to: "2026-12-06", partial: true },
      { key: "2026-12-07", from: "2026-12-07", to: "2026-12-13", partial: false },
      { key: "2026-12-14", from: "2026-12-14", to: "2026-12-20", partial: false },
      { key: "2026-12-21", from: "2026-12-21", to: "2026-12-27", partial: false },
      { key: "2026-12-28", from: "2026-12-28", to: "2026-12-31", partial: true },
    ]);
  });
});

describe("TC-1110: buckets theo ngày và tháng", () => {
  it("ngày: số điểm = số ngày, không partial", () => {
    expect(buckets("2026-12-14", "2026-12-14", "day")).toEqual([
      { key: "2026-12-14", from: "2026-12-14", to: "2026-12-14", partial: false },
    ]);
    const d92 = buckets("2026-10-01", "2026-12-31", "day");
    expect(d92).toHaveLength(92);
    expect(d92.every((p) => !p.partial && p.from === p.to)).toBe(true);
  });
  it("tháng: kỳ 15/11 - 14/12 cho 2 điểm partial, key là ngày 1", () => {
    expect(buckets("2026-11-15", "2026-12-14", "month")).toEqual([
      { key: "2026-11-01", from: "2026-11-15", to: "2026-11-30", partial: true },
      { key: "2026-12-01", from: "2026-12-01", to: "2026-12-14", partial: true },
    ]);
  });
  it("tháng trọn: không partial", () => {
    expect(buckets("2026-11-01", "2026-11-30", "month")).toEqual([
      { key: "2026-11-01", from: "2026-11-01", to: "2026-11-30", partial: false },
    ]);
  });
});

describe("TC-1111: biên của buckets", () => {
  it("tuần vắt qua năm", () => {
    const b = buckets("2026-12-28", "2027-01-03", "week");
    expect(b).toEqual([
      { key: "2026-12-28", from: "2026-12-28", to: "2027-01-03", partial: false },
    ]);
    const c = buckets("2026-12-30", "2027-01-05", "week");
    expect(c.map((p) => p.key)).toEqual(["2026-12-28", "2027-01-04"]);
  });
  it("tháng 2 năm nhuận 2028 có 29 ngày", () => {
    const [p] = buckets("2028-02-01", "2028-02-29", "month");
    expect(p).toEqual({ key: "2028-02-01", from: "2028-02-01", to: "2028-02-29", partial: false });
    expect(daysBetween("2028-02-01", "2028-02-29")).toBe(29);
  });
  it("kỳ 366 ngày: ≤ 53 điểm tuần, ≤ 13 điểm tháng, liền nhau không hở không chồng", () => {
    const from = "2028-01-01";
    const to = "2028-12-31";
    expect(daysBetween(from, to)).toBe(366);
    for (const [group, max] of [
      ["week", 53],
      ["month", 13],
    ] as const) {
      const b = buckets(from, to, group);
      expect(b.length).toBeLessThanOrEqual(max);
      expect(b[0]?.from).toBe(from);
      expect(b[b.length - 1]?.to).toBe(to);
      for (let i = 1; i < b.length; i++) {
        const prev = b[i - 1];
        const cur = b[i];
        expect(cur && prev && cur.from > prev.to).toBe(true);
        // liền nhau: ngày sau `to` của điểm trước là `from` của điểm sau
        expect(cur && prev && buckets(prev.to, cur.from, "day").length === 2).toBe(true);
      }
    }
  });
});

describe("TC-1112: previousPeriod 30 ngày gần nhất", () => {
  it("cùng 30 ngày, liền ngay trước", () => {
    expect(previousPeriod("2026-11-15", "2026-12-14")).toEqual({
      from: "2026-10-16",
      to: "2026-11-14",
    });
    expect(daysBetween("2026-10-16", "2026-11-14")).toBe(30);
  });
});

describe("TC-1113: previousPeriod theo hình dạng khoảng", () => {
  it.each([
    ["2027-03-01", "2027-03-31", "2027-02-01", "2027-02-28"],
    ["2028-03-01", "2028-03-31", "2028-02-01", "2028-02-29"],
    ["2026-05-01", "2026-05-31", "2026-04-01", "2026-04-30"],
    ["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30"],
    ["2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31"], // tuỳ chọn vẫn là trọn tháng
    ["2026-01-01", "2026-12-31", "2025-01-01", "2025-12-31"], // trọn năm
    ["2028-01-01", "2028-12-31", "2027-01-01", "2027-12-31"],
  ])("%s – %s → %s – %s", (from, to, pf, pt) => {
    expect(previousPeriod(from, to)).toEqual({ from: pf, to: pt });
  });
  it("kỳ 7 ngày bất kỳ → 7 ngày liền trước", () => {
    expect(previousPeriod("2026-12-14", "2026-12-20")).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
    });
  });
});

describe("TC-1114: previousPeriod trước năm 2000 → null", () => {
  it.each([
    ["2000-01-01", "2000-01-30"],
    ["2000-01-01", "2000-01-31"],
    ["2000-01-01", "2000-12-31"],
    ["2000-01-05", "2000-01-31"],
  ])("%s – %s", (from, to) => {
    expect(previousPeriod(from, to)).toBeNull();
  });
  it("sát biên vẫn có kỳ trước", () => {
    expect(previousPeriod("2000-02-01", "2000-02-29")).toEqual({
      from: "2000-01-01",
      to: "2000-01-31",
    });
  });
});

describe("TC-1115: weekdayCounts, monthsOverlapping", () => {
  it("kỳ 7 ngày: mỗi thứ 1 ngày", () => {
    const c = weekdayCounts("2026-12-14", "2026-12-20");
    expect([...c.values()]).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
  it("01/12 - 31/12/2026: thứ Ba, Tư, Năm có 5 ngày, còn lại 4", () => {
    const c = weekdayCounts("2026-12-01", "2026-12-31");
    expect(c.get(2)).toBe(5);
    expect(c.get(3)).toBe(5);
    expect(c.get(4)).toBe(5);
    for (const d of [0, 1, 5, 6]) expect(c.get(d)).toBe(4);
  });
  it("monthsOverlapping: kỳ 366 ngày ≤ 13 tháng, đúng định dạng", () => {
    const m = monthsOverlapping("2026-12-15", "2027-12-15");
    expect(m).toHaveLength(13);
    expect(m[0]).toBe("2026-12");
    expect(m[12]).toBe("2027-12");
    expect(m.every((x) => /^\d{4}-\d{2}$/.test(x))).toBe(true);
  });
});
