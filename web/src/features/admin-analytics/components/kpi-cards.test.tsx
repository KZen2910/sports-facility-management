// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { occupancyData, summaryData } from "../fixtures";
import { KpiCards } from "./kpi-cards";

// admin-analytics TC-1230..TC-1234 (AC-01.3, AC-01.4, AC-01.6, AC-04.3, AC-04.4, AC-03.2)
const nb = " "; // getByText chuẩn hoá khoảng trắng không ngắt thành dấu cách

function renderCards(over: Partial<React.ComponentProps<typeof KpiCards>> = {}) {
  return render(
    <KpiCards
      summary={summaryData()}
      summaryLoading={false}
      summaryError={false}
      onRetrySummary={() => undefined}
      occupancy={occupancyData()}
      occupancyLoading={false}
      occupancyError={false}
      onRetryOccupancy={() => undefined}
      compare
      {...over}
    />,
  );
}
const card = (title: string) =>
  screen.getByRole("heading", { level: 3, name: title }).closest("article") as HTMLElement;

afterEach(cleanup);

describe("9 thẻ chỉ số (TC-1230)", () => {
  it("đúng số liệu AC-01.3 và các ghi chú", () => {
    renderCards();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(9);
    expect(within(card("Doanh thu")).getByText(`12.450.000${nb}₫`)).toBeTruthy();
    expect(
      within(card("Doanh thu")).getByText("Tạm tính theo ngày chơi, gồm đơn chưa diễn ra"),
    ).toBeTruthy();
    expect(within(card("Doanh thu")).queryByText("Gồm ngày chưa tới")).toBeNull();
    expect(within(card("Số đơn")).getAllByText(/86/).length).toBeGreaterThan(0);
    expect(within(card("Giờ đã bán")).getByText("121,5 giờ")).toBeTruthy();
    expect(within(card("Giá trị trung bình / đơn")).getByText(`144.767${nb}₫`)).toBeTruthy();
    expect(within(card("Tỷ lệ lấp đầy")).getByText("42%")).toBeTruthy();
    const cancel = card("Tỷ lệ huỷ");
    expect(within(cancel).getByText("4%")).toBeTruthy();
    expect(within(cancel).getByText("(4 / 90 đơn)")).toBeTruthy();
    expect(within(cancel).getByText("Khách huỷ 3 · Quản lý huỷ hộ 1")).toBeTruthy();
    expect(within(cancel).getByText("Theo ngày chơi")).toBeTruthy();
    expect(within(card("Chi phí")).getByText(`30.000.000${nb}₫`)).toBeTruthy();
    expect(within(card("Chi phí")).getByText("Phân bổ theo ngày từ chi phí tháng")).toBeTruthy();
  });

  it("kỳ có ngày chưa tới → nhãn 'Gồm ngày chưa tới'", () => {
    renderCards({ summary: summaryData({ includesFuture: true }) });
    expect(within(card("Doanh thu")).getByText("Gồm ngày chưa tới")).toBeTruthy();
  });
});

describe("rỗng (TC-1231)", () => {
  it("0 đơn: 0 ₫, 0 đơn; trung bình và tỷ lệ huỷ là —; biên —", () => {
    renderCards({
      summary: summaryData({
        revenue: { value: "0", previous: "0", direction: "same", changePercent: 0 },
        bookings: { value: 0, previous: 0, direction: "same", changePercent: 0 },
        soldMinutes: { value: 0, previous: 0, direction: "same", changePercent: 0 },
        averageOrder: { value: null, previous: null, direction: null, changePercent: null },
        cancellation: {
          cancelled: 0,
          base: 0,
          byCustomer: 0,
          byAdmin: 0,
          rate: null,
          previousRate: null,
          diffPoints: null,
        },
        cost: {
          value: "0",
          previous: "0",
          direction: "same",
          changePercent: 0,
          byCategory: [],
          notices: [],
        },
        profit: { value: "0", previous: "0", diff: "0" },
        margin: { rate: null, previousRate: null, diffPoints: null },
      }),
    });
    expect(within(card("Doanh thu")).getByText(`0${nb}₫`)).toBeTruthy();
    expect(within(card("Số đơn")).getAllByText(/0 đơn/).length).toBeGreaterThan(0);
    expect(within(card("Giá trị trung bình / đơn")).getByText("—")).toBeTruthy();
    expect(within(card("Tỷ lệ huỷ")).getByText("—")).toBeTruthy();
    expect(within(card("Biên lợi nhuận")).getByText("—")).toBeTruthy();
  });
});

describe("lỗ (TC-1232)", () => {
  it("lợi nhuận âm: dấu − và chữ Lỗ; biên −119%", () => {
    renderCards({
      summary: summaryData({
        profit: { value: "-3800000", previous: null, diff: null },
        margin: { rate: -119, previousRate: null, diffPoints: null },
      }),
    });
    expect(within(card("Lợi nhuận")).getByText(`−3.800.000${nb}₫ (Lỗ)`)).toBeTruthy();
    expect(within(card("Biên lợi nhuận")).getByText("−119%")).toBeTruthy();
  });
});

describe("so sánh (TC-1233)", () => {
  it("3 kiểu: % , tiền, điểm %", () => {
    renderCards();
    expect(within(card("Doanh thu")).getByText("▲ 12% so với kỳ trước")).toBeTruthy();
    expect(within(card("Lợi nhuận")).getByText(`▲ 2.000.000${nb}₫ so với kỳ trước`)).toBeTruthy();
    expect(within(card("Biên lợi nhuận")).getByText("▲ 9 điểm % so với kỳ trước")).toBeTruthy();
    expect(within(card("Tỷ lệ lấp đầy")).getByText("▼ 3 điểm % so với kỳ trước")).toBeTruthy();
    expect(within(card("Tỷ lệ huỷ")).getByText("▼ 2 điểm % so với kỳ trước")).toBeTruthy();
  });
  it("không có kỳ trước → 'Không có kỳ trước'; tắt so sánh → không còn dòng so sánh", () => {
    const { unmount } = renderCards({ summary: summaryData({ previous: null }) });
    expect(within(card("Doanh thu")).getByText("Không có kỳ trước")).toBeTruthy();
    unmount();
    renderCards({ compare: false });
    expect(screen.queryByText(/so với kỳ trước/)).toBeNull();
  });
});

describe("lọc theo môn (TC-1234, BR-12)", () => {
  it("ẩn Chi phí, Lợi nhuận, Biên; hiện ghi chú", () => {
    renderCards({ summary: summaryData({ cost: null, profit: null, margin: null }) });
    expect(screen.queryByRole("heading", { name: "Chi phí" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Lợi nhuận" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Biên lợi nhuận" })).toBeNull();
    expect(
      screen.getByText("Chi phí nhập theo cụm sân nên không tính lợi nhuận theo môn"),
    ).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(6);
  });
});

describe("4 trạng thái riêng", () => {
  it("skeleton; lỗi chỉ số + Thử lại; thẻ lấp đầy lỗi riêng", () => {
    const retry = vi.fn();
    const { unmount } = renderCards({ summary: undefined, summaryLoading: true });
    expect(screen.getByTestId("kpi-skeleton")).toBeTruthy();
    unmount();
    const r = renderCards({ summary: undefined, summaryError: true, onRetrySummary: retry });
    expect(screen.getByText("Không tải được chỉ số")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalled();
    r.unmount();
    const retryOcc = vi.fn();
    renderCards({ occupancy: undefined, occupancyError: true, onRetryOccupancy: retryOcc });
    expect(screen.getByText("Không tải được tỷ lệ lấp đầy")).toBeTruthy();
    expect(within(card("Doanh thu")).getByText(`12.450.000${nb}₫`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retryOcc).toHaveBeenCalled();
  });
});

describe("lỗi / mờ độc lập giữa chỉ số (A1) và tỷ lệ lấp đầy (A4)", () => {
  it("A1 lỗi nhưng A4 có dữ liệu: vẫn hiện thẻ Tỷ lệ lấp đầy (AC-02.8)", () => {
    renderCards({ summary: undefined, summaryError: true });
    expect(screen.getByText("Không tải được chỉ số")).toBeTruthy();
    expect(within(card("Tỷ lệ lấp đầy")).getAllByText(/%/).length).toBeGreaterThan(0);
  });

  it("A1 lỗi và A4 đang tải: thẻ lấp đầy là skeleton", () => {
    renderCards({
      summary: undefined,
      summaryError: true,
      occupancy: undefined,
      occupancyLoading: true,
    });
    expect(screen.getByTestId("occupancy-card-skeleton")).toBeTruthy();
  });

  it("mờ + aria-busy theo từng truy vấn: A4 đang tải lại không làm mờ thẻ của A1, và ngược lại", () => {
    const { unmount } = renderCards({ occupancyStale: true });
    expect(card("Tỷ lệ lấp đầy").getAttribute("aria-busy")).toBe("true");
    expect(card("Doanh thu").getAttribute("aria-busy")).toBeNull();
    unmount();
    renderCards({ stale: true });
    expect(card("Doanh thu").getAttribute("aria-busy")).toBe("true");
    expect(card("Tỷ lệ lấp đầy").getAttribute("aria-busy")).toBeNull();
  });

  it("API bận: hiện 'Hệ thống đang bận, vui lòng thử lại' kèm Thử lại thay cho mô tả lỗi mạng", () => {
    renderCards({ summary: undefined, summaryError: true, summaryBusy: true });
    expect(screen.getByText("Hệ thống đang bận, vui lòng thử lại")).toBeTruthy();
    expect(screen.queryByText(/Kiểm tra kết nối mạng/)).toBeNull();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });
});
