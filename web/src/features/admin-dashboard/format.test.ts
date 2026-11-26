import { describe, expect, it } from "vitest";
import {
  barPercent,
  compareText,
  isLowRate,
  lastUpdatedText,
  occupancyCaption,
  periodCaption,
  rateText,
} from "./format";
import type { Direction, PeriodKey } from "./types";

// admin-dashboard TC-126 (bắt buộc, compareText), TC-127 (periodCaption), Q-QA-03 (ngưỡng Vắng).

describe("TC-126 compareText", () => {
  it.each<[Direction, number | null, PeriodKey, string, string]>([
    ["up", 12, "week", "▲ 12% so với tuần trước", "up"],
    ["down", -5, "week", "▼ 5% so với tuần trước", "down"],
    ["up", 0, "month", "▲ dưới 1% so với tháng trước", "up"],
    ["down", 0, "today", "▼ dưới 1% so với hôm qua", "down"],
    ["same", 0, "week", "Không đổi", "neutral"],
    ["up", null, "month", "Kỳ trước chưa có doanh thu", "neutral"],
    ["same", null, "today", "Không đổi", "neutral"],
    ["down", -100, "today", "▼ 100% so với hôm qua", "down"],
    ["up", 23900, "month", "▲ 23.900% so với tháng trước", "up"],
    ["up", 12, "today", "▲ 12% so với hôm qua", "up"],
  ])("%s %s %s → %s", (direction, changePercent, key, text, tone) => {
    expect(compareText({ key, direction, changePercent })).toEqual({ text, tone });
  });
});

describe("TC-127 periodCaption", () => {
  it("hôm nay, tuần, tháng", () => {
    expect(periodCaption("today", "2026-11-26", "2026-11-26")).toBe("26/11/2026");
    expect(periodCaption("week", "2026-11-23", "2026-11-29")).toBe("23/11 – 29/11");
    expect(periodCaption("month", "2026-11-01", "2026-11-30")).toBe("11/2026");
  });

  it("tuần vắt năm ghi đủ năm", () => {
    expect(periodCaption("week", "2026-12-28", "2027-01-03")).toBe("28/12/2026 – 03/01/2027");
  });

  it("chú thích biểu đồ", () => {
    expect(occupancyCaption(7, "2026-11-20", "2026-11-26")).toBe(
      "Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất (20/11 – 26/11)",
    );
  });
});

describe("Vắng, thanh, chữ %", () => {
  it.each([
    [29, true],
    [30, false],
    [0, true],
    [75, false],
    [null, false],
  ])("rate %s → Vắng %s (Q-QA-03)", (rate, low) => {
    expect(isLowRate(rate)).toBe(low);
  });

  it("thanh kẹp 0..100", () => {
    expect(barPercent(120)).toBe(100);
    expect(barPercent(-3)).toBe(0);
    expect(barPercent(null)).toBe(0);
    expect(barPercent(75)).toBe(75);
  });

  it("chữ %", () => {
    expect(rateText({ rate: 75 })).toBe("75%");
    expect(rateText({ rate: null })).toBe("–");
  });
});

describe("TC-133 Cập nhật lúc", () => {
  it("lấy serverTime mới nhất, giờ VN", () => {
    expect(
      lastUpdatedText([
        "2026-11-26T03:00:00.000Z",
        undefined,
        "2026-11-26T03:05:00.000Z",
        "2026-11-26T02:59:00.000Z",
      ]),
    ).toBe("Cập nhật lúc 10:05");
  });

  it("chưa có khối nào → null", () => {
    expect(lastUpdatedText([undefined, "x"])).toBeNull();
  });
});
