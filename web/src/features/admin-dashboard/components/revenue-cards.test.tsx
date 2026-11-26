// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { revenueData } from "../fixtures";
import { RevenueCards } from "./revenue-cards";

// admin-dashboard TC-134 (AC-01.1..AC-01.5): 3 thẻ doanh thu, 4 trạng thái.

const NBSP = " ";
afterEach(cleanup);

const renderCards = (props: Partial<Parameters<typeof RevenueCards>[0]> = {}) =>
  render(
    <RevenueCards
      periods={revenueData().periods}
      loading={false}
      error={false}
      onRetry={vi.fn()}
      {...props}
    />,
  );

describe("TC-134 thẻ doanh thu", () => {
  it("có dữ liệu: tiêu đề, kỳ, tiền, số đơn, so sánh, ghi chú", () => {
    renderCards();
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(3);
    const [todayCard, week, month] = cards.map((c) => within(c));
    expect(todayCard.getByRole("heading", { level: 3, name: "Hôm nay" })).toBeTruthy();
    expect(todayCard.getByText("26/11/2026")).toBeTruthy();
    expect(todayCard.getByText(`750.000${NBSP}₫`)).toBeTruthy();
    expect(todayCard.getByText("2 đơn")).toBeTruthy();
    const up = todayCard.getByText("▲ 25% so với hôm qua");
    expect(up.className).toContain("text-green-700");
    expect(week.getByText("23/11 – 29/11")).toBeTruthy();
    const down = week.getByText("▼ 5% so với tuần trước");
    expect(down.className).toContain("text-red-700");
    expect(month.getByText("11/2026")).toBeTruthy();
    expect(month.getByText("Kỳ trước chưa có doanh thu")).toBeTruthy();
    expect(screen.getAllByText("Tạm tính theo ngày chơi, gồm đơn chưa diễn ra")).toHaveLength(3);
  });

  it("rỗng: 0 ₫, 0 đơn, Không đổi (không coi là lỗi)", () => {
    const periods = revenueData().periods.map((p) => ({
      ...p,
      amount: "0",
      count: 0,
      previous: { ...p.previous, amount: "0", count: 0 },
      direction: "same" as const,
      changePercent: null,
    }));
    renderCards({ periods });
    expect(screen.getAllByText(`0${NBSP}₫`)).toHaveLength(3);
    expect(screen.getAllByText("0 đơn")).toHaveLength(3);
    expect(screen.getAllByText("Không đổi")).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("đang tải: skeleton 3 thẻ", () => {
    renderCards({ periods: undefined, loading: true });
    expect(screen.getByTestId("revenue-skeleton").children).toHaveLength(3);
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("lỗi: một khối lỗi thay cả hàng, Thử lại gọi lại", () => {
    const onRetry = vi.fn();
    renderCards({ periods: undefined, error: true, onRetry });
    expect(screen.getByRole("alert").textContent).toContain("Không tải được số liệu doanh thu");
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("tổng lớn vượt MAX_SAFE_INTEGER đúng từng chữ số", () => {
    const periods = revenueData().periods;
    periods[2] = { ...periods[2], amount: "99999999999999999" };
    renderCards({ periods });
    expect(screen.getByText(`99.999.999.999.999.999${NBSP}₫`)).toBeTruthy();
  });
});
