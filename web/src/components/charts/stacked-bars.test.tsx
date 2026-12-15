// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { StackedBars, type StackPoint } from "./stacked-bars";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1242 (AC-02.4)
const point = (i: number, n: number, r: number): StackPoint => ({
  key: `p${i}`,
  axisLabel: `0${i + 1}/12`,
  summary: `0${i + 1}/12: Khách mới ${n}, Khách quay lại ${r}`,
  newCustomers: n,
  returningCustomers: r,
});

afterEach(cleanup);

describe("StackedBars (TC-1242)", () => {
  it.each([1, 5, 12])(
    "%i điểm: cao cố định 220, bề rộng ≥ 44px mỗi điểm; tên vùng khác biểu đồ thời gian",
    (n) => {
      render(<StackedBars points={Array.from({ length: n }, (_, i) => point(i, 1, 2))} />);
      const svg = screen.getByTestId("chart-scroll").querySelector("svg") as SVGElement;
      expect(svg.getAttribute("height")).toBe("220");
      expect((Number(svg.getAttribute("width")) - 36) / n).toBeGreaterThanOrEqual(44);
      expect(screen.getByRole("region").getAttribute("aria-label")).toContain("khách mới");
    },
  );

  it("số trên đoạn Khách mới dùng chữ tối (không phải màu nền trắng)", () => {
    const { container } = render(<StackedBars points={[point(0, 9, 9)]} />);
    const texts = [...container.querySelectorAll("text")].filter((t) => t.textContent === "9");
    expect(texts.map((t) => t.getAttribute("class")).sort()).toEqual([
      "fill-background",
      "fill-chart-4-contrast",
    ]);
  });

  it("mỗi cột có số bằng chữ và aria-label đủ câu", () => {
    const { container } = render(<StackedBars points={[point(0, 5, 10), point(1, 0, 0)]} />);
    const texts = [...container.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toContain("5");
    expect(texts).toContain("10");
    const items = screen.getAllByRole("img");
    expect(items[0].getAttribute("aria-label")).toBe("01/12: Khách mới 5, Khách quay lại 10");
    fireEvent.focus(items[0]);
    expect(screen.getByTestId("chart-readout").textContent).toContain("Khách mới 5");
  });

  it("> 14 điểm cuộn trong khung; không NaN khi toàn 0; không lỗi axe", async () => {
    const zeros = Array.from({ length: 15 }, (_, i) => point(i, 0, 0));
    const { container } = render(<StackedBars points={zeros} />);
    expect(screen.getByTestId("chart-scroll").getAttribute("tabindex")).toBe("0");
    expect(
      screen.getAllByRole("img").filter((i) => i.getAttribute("tabindex") === "0"),
    ).toHaveLength(1);
    expect(container.innerHTML).not.toContain("NaN");
    expect(await axeViolations(container)).toEqual([]);
  });
});
