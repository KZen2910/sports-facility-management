// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverdueCard } from "./overdue-card";
import { QuickLinks } from "./quick-links";

// admin-dashboard TC-140 (AC-05.1, AC-05.2): việc quá hạn, truy cập nhanh.

afterEach(cleanup);

describe("TC-140 việc quá hạn", () => {
  it("có việc: chữ + số + icon, cả thẻ là link Kanban lọc quá hạn", () => {
    render(<OverdueCard count={3} loading={false} error={false} onRetry={vi.fn()} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/admin/tasks?due=overdue");
    expect(link.textContent).toBe("Việc quá hạn3Xem việc");
    expect(link.querySelectorAll("svg[aria-hidden='true']")).toHaveLength(2);
  });

  it("không có việc: câu trung tính, không link", () => {
    render(<OverdueCard count={0} loading={false} error={false} onRetry={vi.fn()} />);
    expect(screen.getByText("Không có việc quá hạn")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("tải / lỗi", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <OverdueCard count={undefined} loading error={false} onRetry={onRetry} />,
    );
    expect(screen.getByTestId("overdue-skeleton")).toBeTruthy();
    rerender(<OverdueCard count={undefined} loading={false} error onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("Không tải được việc quá hạn");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("TC-140 truy cập nhanh", () => {
  it("đúng 7 link có chữ từ ADMIN_NAV (không có Tổng quan), icon aria-hidden, cao 44px", () => {
    render(<QuickLinks />);
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Đơn đặt sân", "/admin/bookings"],
      ["Lịch tổng", "/admin/calendar"],
      ["Công việc", "/admin/tasks"],
      ["Cụm sân", "/admin/venues"],
      ["Bảng giá", "/admin/pricing"],
      ["Nhân viên", "/admin/staff"],
      ["Khách hàng", "/admin/customers"],
    ]);
    for (const link of links) {
      expect(link.className).toContain("min-h-11");
      expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
