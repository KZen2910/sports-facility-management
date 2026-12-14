// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { ChartFrame, type ChartFrameProps } from "./chart-frame";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1238 (AC-02.6) và 4 trạng thái của khối (AC-02.8)
const base: ChartFrameProps = {
  id: "demo",
  title: "Doanh thu theo cụm",
  state: "ready",
  errorTitle: "Không tải được doanh thu",
  onRetry: () => undefined,
  emptyMessage: "Chưa có doanh thu trong kỳ này",
  legend: [{ label: "Doanh thu", color: "chart-1" }],
  table: {
    caption: "Doanh thu theo cụm sân",
    head: ["Tên", "Doanh thu"],
    rows: [["Sao Mai", "7.000.000 ₫"]],
  },
};

afterEach(cleanup);

describe("ChartFrame (TC-1238)", () => {
  it("figure có figcaption h2; chú giải bằng chữ", () => {
    render(<ChartFrame {...base}>nội dung</ChartFrame>);
    expect(screen.getByRole("figure", { name: "Doanh thu theo cụm" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Doanh thu theo cụm" })).toBeTruthy();
    expect(screen.getByText("Doanh thu")).toBeTruthy();
  });

  it("nút Xem dạng bảng đổi aria-expanded và mở bảng có caption, th scope", () => {
    render(<ChartFrame {...base}>x</ChartFrame>);
    const button = screen.getByRole("button", { name: "Xem dạng bảng" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const table = screen.getByRole("table", { name: "Doanh thu theo cụm sân" });
    expect(table).toBeTruthy();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    expect(screen.getByRole("rowheader", { name: "Sao Mai" }).getAttribute("scope")).toBe("row");
    expect(screen.getByText("7.000.000 ₫")).toBeTruthy();
  });

  it("4 trạng thái: skeleton, lỗi + Thử lại, rỗng, có dữ liệu", () => {
    const retry = vi.fn();
    const { rerender } = render(<ChartFrame {...base} state="loading" />);
    expect(screen.getByTestId("demo-skeleton")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /dạng bảng/ })).toBeNull();

    rerender(<ChartFrame {...base} state="error" onRetry={retry} />);
    expect(screen.getByText("Không tải được doanh thu")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalledTimes(1);

    rerender(<ChartFrame {...base} state="empty" />);
    expect(screen.getByText("Chưa có doanh thu trong kỳ này")).toBeTruthy();

    rerender(<ChartFrame {...base}>dữ liệu</ChartFrame>);
    expect(screen.getByText("dữ liệu")).toBeTruthy();
  });

  it("busy: aria-busy, giữ dữ liệu; không lỗi axe", async () => {
    const { container } = render(
      <ChartFrame {...base} busy>
        x
      </ChartFrame>,
    );
    expect(screen.getByRole("figure").getAttribute("aria-busy")).toBe("true");
    expect(await axeViolations(container)).toEqual([]);
  });
});
