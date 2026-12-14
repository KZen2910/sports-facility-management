// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { READOUT_IDLE, TimeSeriesChart, type TimePoint } from "./time-series-chart";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1232, TC-1236, TC-1237 (AC-02.1, AC-02.6, AC-02.7)
const point = (i: number, over: Partial<TimePoint> = {}): TimePoint => ({
  key: `2026-12-${String(i + 1).padStart(2, "0")}`,
  axisLabel: `${String(i + 1).padStart(2, "0")}/12`,
  summary: `${i + 1}/12: Doanh thu 3.200.000 ₫, Chi phí 7.000.000 ₫, Lợi nhuận −3.800.000 ₫ (Lỗ)`,
  revenue: 3_200_000,
  cost: 7_000_000,
  profit: -3_800_000,
  previousRevenue: 2_000_000,
  ...over,
});
const many = (n: number, over: Partial<TimePoint> = {}) =>
  Array.from({ length: n }, (_, i) => point(i, over));

afterEach(cleanup);

describe("TimeSeriesChart (TC-1236)", () => {
  it("cột + đường lợi nhuận + đường kỳ trước; có đường 0 khi lợi nhuận âm", () => {
    const { container } = render(<TimeSeriesChart points={many(3)} showPrevious />);
    expect(container.querySelector('[data-testid="zero-line"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="profit-line"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="previous-line"]')).toBeTruthy();
  });

  it("tắt so sánh: không có đường kỳ trước", () => {
    const { container } = render(<TimeSeriesChart points={many(3)} showPrevious={false} />);
    expect(container.querySelector('[data-testid="previous-line"]')).toBeNull();
  });

  it("mỗi điểm focus được, aria-label đủ câu (Lỗ); focus hiện chi tiết", () => {
    render(<TimeSeriesChart points={many(3)} showPrevious />);
    expect(screen.getByTestId("chart-readout").textContent).toBe(READOUT_IDLE);
    const items = screen.getAllByRole("img");
    expect(items).toHaveLength(3);
    expect(items[0].getAttribute("tabindex")).toBe("0");
    expect(items[0].getAttribute("aria-label")).toContain("Lợi nhuận −3.800.000 ₫ (Lỗ)");
    fireEvent.focus(items[1]);
    expect(screen.getByTestId("chart-readout").textContent).toContain("2/12");
    fireEvent.blur(items[1]);
    expect(screen.getByTestId("chart-readout").textContent).toBe(READOUT_IDLE);
    fireEvent.mouseEnter(items[2]);
    expect(screen.getByTestId("chart-readout").textContent).toContain("3/12");
  });

  it("không lỗi axe", async () => {
    const { container } = render(<TimeSeriesChart points={many(3)} showPrevious />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("TimeSeriesChart nhiều điểm, toàn 0 (TC-1237)", () => {
  it("15 điểm: vùng cuộn trong khung, focus được; mỗi điểm ≥ 44px", () => {
    render(<TimeSeriesChart points={many(15)} showPrevious={false} />);
    const region = screen.getByTestId("chart-scroll");
    expect(region.className).toContain("overflow-x-auto");
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(region.getAttribute("aria-label")).toBeTruthy();
    const svg = region.querySelector("svg") as SVGElement;
    const width = Number(svg.getAttribute("width"));
    expect((width - 52) / 15).toBeGreaterThanOrEqual(44);
  });

  it("14 điểm không cuộn", () => {
    render(<TimeSeriesChart points={many(14)} showPrevious={false} />);
    expect(screen.queryByTestId("chart-scroll")).toBeNull();
  });

  it("toàn 0 vẫn đủ trục, không NaN", () => {
    const zeros = many(3, { revenue: 0, cost: 0, profit: 0, previousRevenue: null });
    const { container } = render(<TimeSeriesChart points={zeros} showPrevious={false} />);
    expect(container.innerHTML).not.toContain("NaN");
    expect(within(container as HTMLElement).getAllByText("0").length).toBeGreaterThan(0);
  });
});
