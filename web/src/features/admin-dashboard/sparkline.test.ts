import { describe, expect, it } from "vitest";
import { daySeries } from "./fixtures";
import { SPARK_HEIGHT, buildSparkline, sparklineSummary } from "./sparkline";

// wave2 điểm 7: dữ liệu thuần của sparkline (cắt ở hôm nay, đường phẳng, câu sr-only).

const NBSP = " ";

describe("buildSparkline", () => {
  it("không có series hoặc dưới 2 ngày tới hôm nay → null (không vẽ)", () => {
    expect(buildSparkline(undefined, "2026-11-26")).toBeNull();
    expect(buildSparkline([], "2026-11-26")).toBeNull();
    // Thứ Hai là hôm nay: tuần chỉ có 1 ngày tới hôm nay
    expect(buildSparkline(daySeries("2026-11-23", ["1", "2", "3"]), "2026-11-23")).toBeNull();
  });

  it("không vẽ ngày sau hôm nay (cắt theo ngày VN của API)", () => {
    const series = daySeries("2026-11-23", ["100", "200", "300", "400", "500", "600", "700"]);
    const spark = buildSparkline(series, "2026-11-26");
    expect(spark?.points.map((p) => p.date)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
    ]);
    // x theo cả tuần: hôm nay (ngày thứ 4 / 7) nằm giữa, phần sau để trống
    expect(spark?.points[3].x).toBe(50);
  });

  it("điểm cao nhất ở sát trên, điểm 0 ở đáy; peak là ngày cao nhất", () => {
    const spark = buildSparkline(daySeries("2026-11-20", ["0", "1200000", "600000"]), "2026-11-22");
    const ys = spark?.points.map((p) => p.y) ?? [];
    expect(ys[0]).toBeGreaterThan(ys[2]);
    expect(ys[2]).toBeGreaterThan(ys[1]);
    expect(ys[0]).toBeLessThan(SPARK_HEIGHT);
    expect(spark?.peak).toEqual({ date: "2026-11-21", amount: "1200000" });
  });

  it("0 đơn cả kỳ → đường phẳng, không có peak", () => {
    const spark = buildSparkline(daySeries("2026-11-20", ["0", "0", "0"]), "2026-11-22");
    expect(new Set(spark?.points.map((p) => p.y)).size).toBe(1);
    expect(spark?.peak).toBeNull();
    expect(spark && sparklineSummary(spark)).toBe("Chưa có doanh thu trong các ngày này");
  });

  it("câu tóm tắt: số tiền qua formatVnd, ngày dd/MM", () => {
    const spark = buildSparkline(daySeries("2026-11-24", ["500000", "1200000", "0"]), "2026-11-26");
    expect(spark && sparklineSummary(spark)).toBe(`Cao nhất 1.200.000${NBSP}₫ ngày 25/11`);
  });
});
