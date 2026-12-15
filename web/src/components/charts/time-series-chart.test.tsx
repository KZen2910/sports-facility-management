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
    // roving tabindex: chỉ điểm đầu là điểm dừng Tab
    expect(items.map((i) => i.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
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

  it.each([1, 5, 14, 15, 40])(
    "%i điểm: cao cố định 240, bề rộng ≥ 44px mỗi điểm, vùng cuộn có tên",
    (n) => {
      render(<TimeSeriesChart points={many(n)} showPrevious={false} />);
      const svg = screen.getByTestId("chart-scroll").querySelector("svg") as SVGElement;
      expect(svg.getAttribute("height")).toBe("240");
      expect((Number(svg.getAttribute("width")) - 52) / n).toBeGreaterThanOrEqual(44);
      expect(screen.getByRole("region").getAttribute("aria-label")).toContain("cuộn ngang");
    },
  );

  it("khung rộng thì dãn cột nhưng không quá 120px; 1 điểm không phình theo bề rộng khung", () => {
    const observers: Array<(entries: unknown[]) => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: (entries: unknown[]) => void) {
          observers.push(cb);
        }
        observe() {
          observers.forEach((cb) => cb([{ contentRect: { width: 1100 } }]));
        }
        disconnect() {}
      },
    );
    try {
      const { unmount } = render(<TimeSeriesChart points={many(5)} showPrevious={false} />);
      let svg = screen.getByTestId("chart-scroll").querySelector("svg") as SVGElement;
      // (1100 − 52) / 5 = 209 → kẹp 120
      expect(svg.getAttribute("width")).toBe(String(52 + 5 * 120));
      unmount();
      render(<TimeSeriesChart points={many(1)} showPrevious={false} />);
      svg = screen.getByTestId("chart-scroll").querySelector("svg") as SVGElement;
      expect(svg.getAttribute("height")).toBe("240");
      expect(Number(svg.getAttribute("width"))).toBeLessThanOrEqual(52 + 120);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("mũi tên / Home / End chuyển điểm; điểm đang focus giữ tabindex 0; quá số điểm không lỗi", () => {
    render(<TimeSeriesChart points={many(4)} showPrevious={false} />);
    const items = screen.getAllByRole("img");
    items[0].focus();
    fireEvent.keyDown(items[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(items[1]);
    expect(items.map((i) => i.getAttribute("tabindex"))).toEqual(["-1", "0", "-1", "-1"]);
    fireEvent.keyDown(items[1], { key: "End" });
    expect(document.activeElement).toBe(items[3]);
    fireEvent.keyDown(items[3], { key: "ArrowRight" });
    expect(document.activeElement).toBe(items[3]);
    fireEvent.keyDown(items[3], { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
  });

  it("điểm đang chọn vượt số điểm (dữ liệu co lại) → về gợi ý mặc định", () => {
    const { rerender } = render(<TimeSeriesChart points={many(5)} showPrevious={false} />);
    fireEvent.mouseEnter(screen.getAllByRole("img")[4]);
    rerender(<TimeSeriesChart points={many(2)} showPrevious={false} />);
    expect(screen.getByTestId("chart-readout").textContent).toBe(READOUT_IDLE);
  });

  it("trục không có vạch lẻ kiểu Anh khi toàn 0 (0,5)", () => {
    const zeros = many(2, { revenue: 0, cost: 0, profit: 0, previousRevenue: null });
    const { container } = render(<TimeSeriesChart points={zeros} showPrevious={false} />);
    const labels = [...container.querySelectorAll("svg text")].map((t) => t.textContent);
    expect(labels.some((t) => /[0-9]\.[0-9]|0,5/.test(t ?? ""))).toBe(false);
  });

  it("toàn 0 vẫn đủ trục, không NaN", () => {
    const zeros = many(3, { revenue: 0, cost: 0, profit: 0, previousRevenue: null });
    const { container } = render(<TimeSeriesChart points={zeros} showPrevious={false} />);
    expect(container.innerHTML).not.toContain("NaN");
    expect(within(container as HTMLElement).getAllByText("0").length).toBeGreaterThan(0);
  });
});
