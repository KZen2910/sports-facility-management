// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import {
  breakdownData,
  customersData,
  occupancyData,
  summaryData,
  timeseriesData,
} from "../fixtures";
import {
  BreakdownBlocks,
  CostCategoryBlock,
  CustomersBlock,
  OccupancyBlock,
  TimeseriesBlock,
} from "./analytics-blocks";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1243 (AC-02.8: 4 trạng thái riêng từng khối), TC-1234 (khối chi phí ẩn khi lọc môn),
// TC-1238 (mỗi khối có Xem dạng bảng), TC-1239 (TQ-10), TC-1218 (quét tĩnh)
afterEach(cleanup);

const ready = { loading: false, error: false, onRetry: () => undefined };
const loading = { ...ready, loading: true };
const failed = (onRetry = vi.fn()) => ({ loading: false, error: true, onRetry });

describe("TimeseriesBlock", () => {
  it("skeleton → lỗi + Thử lại → có dữ liệu với Xem dạng bảng (có dòng Tổng)", () => {
    const retry = vi.fn();
    const { rerender } = render(<TimeseriesBlock data={undefined} block={loading} compare />);
    expect(screen.getByTestId("timeseries-skeleton")).toBeTruthy();
    rerender(<TimeseriesBlock data={undefined} block={failed(retry)} compare />);
    expect(screen.getByText("Không tải được biểu đồ theo thời gian")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(<TimeseriesBlock data={timeseriesData()} block={ready} compare />);
    fireEvent.click(screen.getByRole("button", { name: "Xem dạng bảng" }));
    const table = screen.getByRole("table");
    expect(within(table).getByText("Tổng")).toBeTruthy();
    expect(within(table).getByText("01/12 – 06/12 (một phần)")).toBeTruthy();
    expect(within(table).getAllByText(/−.*\(Lỗ\)/).length).toBeGreaterThan(0);
    // chú giải bằng chữ
    expect(screen.getAllByText("Doanh thu kỳ trước").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Lợi nhuận").length).toBeGreaterThan(0);
  });

  it("kỳ không có đơn: vẫn vẽ trục kèm 'Chưa có đơn nào trong kỳ này'", () => {
    const empty = timeseriesData({
      points: timeseriesData().points.map((p) => ({
        ...p,
        count: 0,
        minutes: 0,
        revenue: "0",
        cost: "0",
        profit: "0",
        previousRevenue: null,
      })),
      totals: { count: 0, minutes: 0, revenue: "0", cost: "0", profit: "0" },
    });
    render(<TimeseriesBlock data={empty} block={ready} compare={false} />);
    expect(screen.getByText("Chưa có đơn nào trong kỳ này")).toBeTruthy();
    expect(screen.getAllByTestId("time-point")).toHaveLength(3);
  });

  it("lọc môn (cost null): không cột chi phí, không đường lợi nhuận, bảng không có cột Chi phí", () => {
    const noCost = timeseriesData({
      points: timeseriesData().points.map((p) => ({ ...p, cost: null, profit: null })),
      totals: { ...timeseriesData().totals, cost: null, profit: null },
    });
    const { container } = render(<TimeseriesBlock data={noCost} block={ready} compare={false} />);
    expect(container.querySelector('[data-testid="profit-line"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Xem dạng bảng" }));
    expect(screen.queryByRole("columnheader", { name: "Chi phí" })).toBeNull();
  });
});

describe("BreakdownBlocks (TC-1239, TQ-10)", () => {
  const render3 = (over: Partial<React.ComponentProps<typeof BreakdownBlocks>> = {}) =>
    render(
      <BreakdownBlocks
        data={breakdownData()}
        block={ready}
        venueFiltered={false}
        sportFiltered={false}
        {...over}
      />,
    );

  it("3 biểu đồ dùng chung một query; sân con có mục Khác ghi số sân gộp", () => {
    render3();
    expect(screen.getByRole("heading", { name: "Doanh thu theo cụm sân" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Doanh thu theo môn" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Doanh thu theo sân con" })).toBeTruthy();
    expect(screen.getByText("Khác")).toBeTruthy();
    expect(screen.getByText("4 sân gộp")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Xem dạng bảng" })).toHaveLength(3);
  });

  it("có venueId → ẩn 'Theo cụm'; có sportId → ẩn 'Theo môn'", () => {
    const { rerender } = render3({ venueFiltered: true });
    expect(screen.queryByRole("heading", { name: "Doanh thu theo cụm sân" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Doanh thu theo môn" })).toBeTruthy();
    rerender(
      <BreakdownBlocks data={breakdownData()} block={ready} venueFiltered={false} sportFiltered />,
    );
    expect(screen.queryByRole("heading", { name: "Doanh thu theo môn" })).toBeNull();
  });

  it("rỗng, lỗi (Thử lại gọi chung một lần), skeleton", () => {
    const retry = vi.fn();
    const { rerender } = render3({
      data: breakdownData({ venues: [], sports: [], courts: [], otherCourts: null, total: "0" }),
    });
    expect(screen.getAllByText("Chưa có doanh thu trong kỳ này")).toHaveLength(3);
    rerender(
      <BreakdownBlocks
        data={undefined}
        block={failed(retry)}
        venueFiltered={false}
        sportFiltered={false}
      />,
    );
    const retries = screen.getAllByRole("button", { name: "Thử lại" });
    expect(retries).toHaveLength(3);
    fireEvent.click(retries[0]);
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(
      <BreakdownBlocks
        data={undefined}
        block={loading}
        venueFiltered={false}
        sportFiltered={false}
      />,
    );
    expect(screen.getByTestId("by-venue-skeleton")).toBeTruthy();
  });
});

describe("OccupancyBlock", () => {
  it("có dữ liệu: bảng nhiệt và bảng thay thế; hasActiveCourts=false → câu rỗng", () => {
    const { rerender } = render(<OccupancyBlock data={occupancyData()} block={ready} />);
    expect(screen.getByTestId("heatmap-desktop")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Xem dạng bảng" }));
    expect(
      within(
        screen.getByRole("table", { name: "Tỷ lệ lấp đầy theo thứ (hàng) và khung giờ (cột)" }),
      ).getByText("Thứ Tư (không có ngày trong kỳ)"),
    ).toBeTruthy();
    rerender(
      <OccupancyBlock
        data={occupancyData({ hasActiveCourts: false, days: [], hours: [] })}
        block={ready}
      />,
    );
    expect(screen.getByText("Không có sân con phù hợp bộ lọc")).toBeTruthy();
  });

  it("lỗi riêng + skeleton", () => {
    const retry = vi.fn();
    const { rerender } = render(<OccupancyBlock data={undefined} block={failed(retry)} />);
    expect(screen.getByText("Không tải được tỷ lệ lấp đầy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalled();
    rerender(<OccupancyBlock data={undefined} block={loading} />);
    expect(screen.getByTestId("occupancy-heatmap-skeleton")).toBeTruthy();
  });
});

describe("CustomersBlock", () => {
  it("dòng tổng lấy từ totals (không cộng các điểm); lỗi và skeleton", () => {
    const retry = vi.fn();
    const { rerender } = render(<CustomersBlock data={customersData()} block={ready} />);
    expect(screen.getByText("Khách mới 12 · Khách quay lại 30")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xem dạng bảng" })).toBeTruthy();
    rerender(<CustomersBlock data={undefined} block={failed(retry)} />);
    expect(screen.getByText("Không tải được số khách")).toBeTruthy();
    rerender(<CustomersBlock data={undefined} block={loading} />);
    expect(screen.getByTestId("customers-skeleton")).toBeTruthy();
  });

  it("nhãn theo độ chia API trả về (data.group), không theo URL (N1)", () => {
    const week = customersData({ group: "week" });
    // Điểm tuần: key = Thứ Hai, from..to là cả tuần → nhãn dạng "dd/MM" của ngày đầu tuần
    render(<CustomersBlock data={week} block={ready} />);
    const first = screen.getAllByRole("img")[0].getAttribute("aria-label") ?? "";
    expect(first).toContain("Khách mới 3");
    expect(first).toMatch(/^01\/12/);
  });

  it("A5 bận: hiện câu 'Hệ thống đang bận' kèm Thử lại", () => {
    render(<CustomersBlock data={undefined} block={{ ...failed(vi.fn()), busy: true }} />);
    expect(screen.getByText("Không tải được số khách")).toBeTruthy();
    expect(screen.getByText("Hệ thống đang bận, vui lòng thử lại")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });
});

describe("CostCategoryBlock", () => {
  it("có dữ liệu: tên danh mục tiếng Việt + tiền + %", () => {
    render(<CostCategoryBlock summary={summaryData()} block={ready} venueId={null} />);
    expect(screen.getByText("Thuê mặt bằng")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
  });
  it("rỗng kèm link Nhập chi phí; lỗi", () => {
    const empty = summaryData({
      cost: {
        value: "0",
        previous: null,
        direction: null,
        changePercent: null,
        byCategory: [],
        notices: [],
      },
    });
    const { rerender } = render(<CostCategoryBlock summary={empty} block={ready} venueId={3} />);
    expect(screen.getByText("Chưa nhập chi phí trong kỳ này")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Nhập chi phí" }).getAttribute("href")).toBe(
      "/admin/analytics/expenses?venueId=3",
    );
    rerender(<CostCategoryBlock summary={undefined} block={failed()} venueId={null} />);
    expect(screen.getByText("Không tải được chi phí theo danh mục")).toBeTruthy();
  });
});

describe("axe trên các khối", () => {
  it("không lỗi a11y", async () => {
    const { container } = render(
      <>
        <TimeseriesBlock data={timeseriesData()} block={ready} compare />
        <BreakdownBlocks
          data={breakdownData()}
          block={ready}
          venueFiltered={false}
          sportFiltered={false}
        />
        <OccupancyBlock data={occupancyData()} block={ready} />
        <CustomersBlock data={customersData()} block={ready} />
        <CostCategoryBlock summary={summaryData()} block={ready} venueId={null} />
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

// TC-1218: quét tĩnh. Định dạng chỉ ở lib/format.ts; màu biểu đồ lấy từ token --chart-*
describe("quét tĩnh (TC-1218)", () => {
  const roots = [
    "../../../features/admin-analytics",
    "../../../features/admin-expenses",
    "../../../components/charts",
  ].map((r) => fileURLToPath(new URL(r, import.meta.url)));
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return files(full);
      return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
    });
  const sources = roots.flatMap(files).map((f) => ({ f, text: readFileSync(f, "utf8") }));

  it("không viết lại Intl.NumberFormat / toLocaleString", () => {
    const bad = sources.filter((s) =>
      /Intl\.(NumberFormat|DateTimeFormat)|toLocale(String|DateString|TimeString)/.test(s.text),
    );
    expect(bad.map((s) => s.f)).toEqual([]);
  });

  it("không mã màu cứng trong biểu đồ (dùng --chart-* / token)", () => {
    const chartFiles = sources.filter((s) =>
      s.f.replaceAll("\\", "/").includes("/components/charts/"),
    );
    expect(chartFiles.length).toBeGreaterThan(5);
    const bad = chartFiles.filter((s) => /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(s.text));
    expect(bad.map((s) => s.f)).toEqual([]);
  });
});
