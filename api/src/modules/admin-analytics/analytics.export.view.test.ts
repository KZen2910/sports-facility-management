import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import {
  ANALYTICS_SHEET_NAMES,
  SPORT_COST_NOTE,
  analyticsFileName,
  expenseSheet,
  infoSheet,
  metricsSheet,
  pointLabel,
  timeSheet,
} from "./analytics.export.view";
import type { Summary } from "./analytics.service";

// admin-analytics TC-1206, TC-1207, TC-1208 (hàm thuần của file Excel: ô số, ô ngày, chuỗi bắt đầu bằng =)

const D = (v: string | number) => new Prisma.Decimal(v);
const summary = (over: Partial<Summary> = {}): Summary =>
  ({
    from: "2026-11-01",
    to: "2026-11-30",
    days: 30,
    includesFuture: false,
    previous: { from: "2026-10-01", to: "2026-10-31" },
    revenue: { value: "12450000", previous: "11100000", direction: "up", changePercent: 12 },
    bookings: { value: 86, previous: 80, direction: "up", changePercent: 8 },
    soldMinutes: { value: 7290, previous: 6900, direction: "up", changePercent: 6 },
    averageOrder: { value: "144767", previous: "138750", direction: "up", changePercent: 4 },
    cancellation: {
      cancelled: 4,
      base: 90,
      byCustomer: 3,
      byAdmin: 1,
      rate: 4,
      previousRate: 6,
      diffPoints: -2,
    },
    cost: {
      value: "30000000",
      previous: "31000000",
      direction: "down",
      changePercent: -3,
      byCategory: [],
      notices: [{ venueId: 4, venueName: "=Cụm B", month: "2026-11", level: "warning" }],
    },
    profit: { value: "-17550000", previous: "-19900000", diff: "2350000" },
    margin: { rate: -141, previousRate: -179, diffPoints: 38 },
    ...over,
  }) as Summary;

const occupancy = { rate: 38, previousRate: 41, diffPoints: -3 };

const series = (cost: string | null, group: "day" | "week" | "month" = "week") => ({
  group,
  previous: null,
  points: [
    {
      key: "2026-10-26",
      from: "2026-11-01",
      to: "2026-11-01",
      partial: true,
      count: 1,
      minutes: 90,
      revenue: "100000",
      cost,
      profit: cost === null ? null : "-1",
      previousRevenue: null,
    },
  ],
  totals: { count: 1, minutes: 90, revenue: "100000", cost, profit: cost === null ? null : "-1" },
});

describe("TC-1205: tên file", () => {
  it("thong-ke_<slug|tat-ca>_<from>_<to>.xlsx", () => {
    expect(analyticsFileName("2026-11-01", "2026-11-30", "sao-mai")).toBe(
      "thong-ke_sao-mai_2026-11-01_2026-11-30.xlsx",
    );
    expect(analyticsFileName("2026-11-01", "2026-11-30", null)).toBe(
      "thong-ke_tat-ca_2026-11-01_2026-11-30.xlsx",
    );
    expect(analyticsFileName("2026-11-01", "2026-11-30", 'A/../b"c')).toBe(
      "thong-ke_abc_2026-11-01_2026-11-30.xlsx",
    );
  });
});

describe("TC-1206: kiểu ô", () => {
  it("sheet Chỉ số: tiền là ô số nguyên, số đơn là ô số", () => {
    const sheet = metricsSheet(summary(), occupancy);
    expect(sheet.name).toBe(ANALYTICS_SHEET_NAMES[1]);
    const revenue = sheet.rows[0]?.cells;
    expect(revenue?.[1]).toMatchObject({ kind: "number", value: 12_450_000 });
    expect(revenue?.[3]).toMatchObject({ kind: "number", value: 1_350_000 });
    expect(sheet.rows[1]?.cells[1]).toMatchObject({ kind: "number", value: 86 });
    const profit = sheet.rows[7]?.cells;
    expect(profit?.[1]).toMatchObject({ kind: "number", value: -17_550_000 });
    expect(profit?.[3]).toMatchObject({ kind: "number", value: 2_350_000 });
  });
  it("sheet Chỉ số có hàng Tỷ lệ lấp đầy (AC-01.3, AC-06.1) sau Giá trị trung bình, trước Tỷ lệ huỷ", () => {
    const sheet = metricsSheet(summary(), occupancy);
    const labels = sheet.rows.map((r) => (r.cells[0] as { value: string }).value);
    expect(labels).toEqual([
      "Doanh thu",
      "Số đơn",
      "Giờ đã bán",
      "Giá trị trung bình / đơn",
      "Tỷ lệ lấp đầy (%)",
      "Tỷ lệ huỷ (%)",
      "Chi phí",
      "Lợi nhuận",
      "Biên lợi nhuận (%)",
    ]);
    const row = sheet.rows[4]?.cells;
    expect(row?.[1]).toMatchObject({ kind: "number", value: 38 });
    expect(row?.[2]).toMatchObject({ kind: "number", value: 41 });
    expect(row?.[3]).toMatchObject({ kind: "number", value: -3 });
  });
  it("tỷ lệ lấp đầy null (không có sân con / kỳ trước) → ô trống, không ghi 0", () => {
    const sheet = metricsSheet(summary(), { rate: null, previousRate: null, diffPoints: null });
    expect(sheet.rows[4]?.cells.slice(1)).toEqual([null, null, null]);
    const noPrev = metricsSheet(summary(), { rate: 38, previousRate: null, diffPoints: null });
    expect(noPrev.rows[4]?.cells[1]).toMatchObject({ kind: "number", value: 38 });
    expect(noPrev.rows[4]?.cells.slice(2)).toEqual([null, null]);
  });
  it("sheet Theo thời gian: độ chia Ngày ghi ô NGÀY (AC-06.2); Tuần / Tháng ghi nhãn chữ", () => {
    const day = timeSheet({
      ...series("1", "day"),
      points: [
        {
          ...series("1", "day").points[0],
          key: "2026-11-01",
          from: "2026-11-01",
          to: "2026-11-01",
          partial: false,
        },
      ],
    } as ReturnType<typeof series>);
    const first = day.rows[0]?.cells[0];
    expect(first).toMatchObject({ kind: "date", format: "dd/mm/yyyy" });
    expect((first as { value: Date }).value.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(timeSheet(series("1", "week")).rows[0]?.cells[0]).toEqual({
      kind: "text",
      value: "01/11 – 01/11 (một phần)",
    });
    expect(timeSheet(series("1", "month")).rows[0]?.cells[0]).toMatchObject({ kind: "text" });
  });
  it("sheet Theo thời gian: dòng Tổng đậm, Chi phí / Lợi nhuận null khi lọc môn", () => {
    const withCost = timeSheet(series("1"));
    expect(withCost.rows.at(-1)).toMatchObject({ bold: true });
    expect(withCost.rows.at(-1)?.cells[3]).toMatchObject({ kind: "number", value: 100_000 });
    const sport = timeSheet(series(null));
    expect(sport.rows[0]?.cells[4]).toBeNull();
    expect(sport.rows[0]?.cells[5]).toBeNull();
  });
  it("nhãn điểm theo độ chia", () => {
    const p = { key: "2026-11-30", from: "2026-12-01", to: "2026-12-06", partial: true };
    expect(pointLabel(p, "week")).toBe("01/12 – 06/12 (một phần)");
    expect(
      pointLabel(
        { key: "2026-12-01", from: "2026-12-01", to: "2026-12-31", partial: false },
        "month",
      ),
    ).toBe("12/2026");
    expect(
      pointLabel(
        { key: "2026-12-14", from: "2026-12-14", to: "2026-12-14", partial: false },
        "day",
      ),
    ).toBe("14/12/2026");
  });
  it("sheet Chi phí: tháng là ô ngày, tiền là ô số", () => {
    const sheet = expenseSheet(
      [
        {
          month: "2026-12",
          venueName: "Cụm A",
          category: "ELECTRICITY",
          amount: D(4_500_000),
          note: "EVN",
        },
      ],
      false,
    );
    const cells = sheet.rows[0]?.cells;
    expect(cells?.[0]).toMatchObject({ kind: "date", format: "mm/yyyy" });
    expect(cells?.[2]).toMatchObject({ kind: "text", value: "Điện" });
    expect(cells?.[3]).toMatchObject({ kind: "number", value: 4_500_000 });
  });
  it("sheet Thông tin ghi 'Xuất lúc … (giờ Việt Nam)' và cụm – tháng chưa nhập", () => {
    const sheet = infoSheet({
      from: "2026-11-01",
      to: "2026-11-30",
      group: "week",
      venueName: null,
      sportName: null,
      summary: summary(),
      now: new Date("2026-12-14T03:05:00Z"),
    });
    const text = JSON.stringify(sheet.rows);
    expect(text).toContain("Xuất lúc 14/12/2026 10:05 (giờ Việt Nam)");
    expect(text).toContain("Chưa nhập chi phí");
    expect(sheet.rows.every((r) => r.cells.every((c) => c === null || c.kind === "text"))).toBe(
      true,
    );
  });
});

describe("TC-1207: chuỗi bắt đầu bằng = + - @ chỉ là ô chữ", () => {
  it.each(['=HYPERLINK("http://x")', "+1", "-1", "@a"])("ghi chú %s", (note) => {
    const sheet = expenseSheet(
      [{ month: "2026-12", venueName: note, category: "OTHER", amount: D(1), note }],
      false,
    );
    const cells = sheet.rows[0]?.cells ?? [];
    expect(cells[1]).toEqual({ kind: "text", value: note });
    expect(cells[4]).toEqual({ kind: "text", value: note });
  });
  it("tên cụm trong sheet Thông tin cũng là ô chữ", () => {
    const sheet = infoSheet({
      from: "2026-11-01",
      to: "2026-11-30",
      group: "day",
      venueName: "=Cụm",
      sportName: null,
      summary: summary(),
      now: new Date(),
    });
    for (const r of sheet.rows)
      for (const c of r.cells) expect(c === null || c.kind === "text").toBe(true);
  });
});

describe("TC-1208: lọc theo môn", () => {
  it("sheet Chi phí chỉ có một dòng giải thích", () => {
    const sheet = expenseSheet([], true);
    expect(sheet.rows).toHaveLength(1);
    expect(sheet.rows[0]?.cells[0]).toEqual({ kind: "text", value: SPORT_COST_NOTE });
    expect(SPORT_COST_NOTE).toBe("Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn");
  });
  it("sheet Chỉ số để trống Chi phí, Lợi nhuận, Biên", () => {
    const sheet = metricsSheet(summary({ cost: null, profit: null, margin: null }), occupancy);
    for (const i of [6, 7, 8])
      expect(sheet.rows[i]?.cells.slice(1).every((c) => c === null)).toBe(true);
  });
});
