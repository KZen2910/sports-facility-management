import { describe, expect, it } from "vitest";
import {
  lastUpdatedText,
  metricCompare,
  moneyDiffCompare,
  pointAxisLabel,
  pointLabel,
  pointSummary,
  pointsCompare,
  profitText,
  sharePercent,
} from "./format";
import type { TimeseriesPoint } from "./types";

// admin-analytics TC-1232, TC-1233 (AC-02.6, AC-04.3, AC-04.4): chữ so sánh, nhãn điểm, số âm có "Lỗ"
const point = (over: Partial<TimeseriesPoint> = {}): TimeseriesPoint => ({
  key: "2026-12-14",
  from: "2026-12-14",
  to: "2026-12-20",
  partial: false,
  count: 7,
  minutes: 540,
  revenue: "3200000",
  cost: "7000000",
  profit: "-3800000",
  previousRevenue: null,
  ...over,
});

describe("so sánh với kỳ trước (TC-1233)", () => {
  it("tăng, giảm, dưới 1%, không đổi, kỳ trước chưa có", () => {
    expect(
      metricCompare({ direction: "up", changePercent: 12, previous: "1" }, "doanh thu"),
    ).toEqual({
      text: "▲ 12% so với kỳ trước",
      tone: "good",
    });
    expect(
      metricCompare({ direction: "down", changePercent: -3, previous: "1" }, "doanh thu").text,
    ).toBe("▼ 3% so với kỳ trước");
    expect(metricCompare({ direction: "up", changePercent: 0, previous: "1" }, "x").text).toBe(
      "▲ dưới 1% so với kỳ trước",
    );
    expect(metricCompare({ direction: "same", changePercent: 0, previous: "1" }, "x").text).toBe(
      "Không đổi",
    );
    expect(
      metricCompare({ direction: "up", changePercent: null, previous: "0" }, "doanh thu").text,
    ).toBe("Kỳ trước chưa có doanh thu");
    expect(
      metricCompare({ direction: null, changePercent: null, previous: null }, "đơn").text,
    ).toBe("Kỳ trước chưa có đơn");
  });
  it("chi phí tăng là xấu (lowerIsBetter)", () => {
    expect(
      metricCompare({ direction: "up", changePercent: 5, previous: "1" }, "chi phí", true).tone,
    ).toBe("bad");
    expect(
      metricCompare({ direction: "down", changePercent: -5, previous: "1" }, "chi phí", true).tone,
    ).toBe("good");
  });
  it("lợi nhuận so bằng tiền; tỷ lệ so bằng điểm %", () => {
    expect(moneyDiffCompare("2000000")).toEqual({
      text: "▲ 2.000.000 ₫ so với kỳ trước",
      tone: "good",
    });
    expect(moneyDiffCompare("-500000")?.text).toBe("▼ 500.000 ₫ so với kỳ trước");
    expect(moneyDiffCompare("0")?.text).toBe("Không đổi");
    expect(moneyDiffCompare(null)).toBeNull();
    expect(pointsCompare(-3)?.text).toBe("▼ 3 điểm % so với kỳ trước");
    expect(pointsCompare(-3, true)?.tone).toBe("good");
    expect(pointsCompare(0)?.text).toBe("Không đổi");
    expect(pointsCompare(null)).toBeNull();
  });
});

describe("nhãn và câu của điểm (TC-1232, AC-02.6)", () => {
  it("nhãn theo độ chia, kèm (một phần)", () => {
    expect(pointLabel(point({ key: "2026-12-14" }), "day")).toBe("14/12");
    expect(pointLabel(point(), "week")).toBe("14/12 – 20/12");
    expect(
      pointLabel(
        point({ key: "2026-12-01", from: "2026-12-01", to: "2026-12-06", partial: true }),
        "week",
      ),
    ).toBe("01/12 – 06/12 (một phần)");
    expect(pointLabel(point({ key: "2026-12-01", partial: true }), "month")).toBe(
      "12/2026 (một phần)",
    );
    expect(pointAxisLabel(point(), "week")).toBe("14/12");
    expect(pointAxisLabel(point({ key: "2026-12-01" }), "month")).toBe("12/2026");
  });
  it("câu đủ AC-02.6 với dấu − và Lỗ", () => {
    expect(pointSummary(point({ count: 0 }), "week", false)).toBe(
      "14/12 – 20/12: Doanh thu 3.200.000 ₫, Chi phí 7.000.000 ₫, Lợi nhuận −3.800.000 ₫ (Lỗ), 0 đơn",
    );
    expect(profitText("5000000")).toBe("5.000.000 ₫");
    expect(profitText("-0")).not.toContain("Lỗ");
  });
  it("kèm doanh thu kỳ trước khi bật so sánh", () => {
    expect(pointSummary(point({ previousRevenue: "2000000" }), "week", true)).toContain(
      "Doanh thu kỳ trước 2.000.000 ₫",
    );
  });
});

describe("khác", () => {
  it("lastUpdatedText lấy serverTime mới nhất (giờ VN)", () => {
    expect(
      lastUpdatedText([undefined, "2026-12-14T03:00:00.000Z", "2026-12-14T03:05:00.000Z"]),
    ).toBe("Cập nhật lúc 10:05");
    expect(lastUpdatedText([undefined])).toBeNull();
  });
  it("sharePercent làm tròn nửa lên bằng BigInt", () => {
    expect(sharePercent("1", "3")).toBe(33);
    expect(sharePercent("1", "8")).toBe(13);
    expect(sharePercent("5", "0")).toBe(0);
    expect(sharePercent("99999999999999999999", "100000000000000000000")).toBe(100);
  });
});
