// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayData } from "../fixtures";
import { TodayStats } from "./today-stats";
import { UpcomingList } from "./upcoming-list";

// admin-dashboard TC-135 (AC-02.1, AC-02.2): 4 ô số hôm nay, Sắp diễn ra.

afterEach(cleanup);

describe("TC-135 khối Hôm nay", () => {
  it("4 ô số + ngày", () => {
    render(<TodayStats today={todayData()} loading={false} error={false} onRetry={vi.fn()} />);
    const pairs = screen
      .getAllByRole("term")
      .map((dt) => `${dt.textContent} ${dt.nextElementSibling?.textContent}`);
    expect(pairs).toEqual([
      "Đơn chơi hôm nay 8",
      "Đã nhận sân 3",
      "Mới đặt hôm nay 5",
      "Đã huỷ hôm nay 2",
    ]);
    expect(screen.getByText("Thứ Năm, 26/11/2026")).toBeTruthy();
  });

  it("rỗng: 4 số 0", () => {
    render(
      <TodayStats
        today={todayData({ counts: { playing: 0, checkedIn: 0, created: 0, cancelled: 0 } })}
        loading={false}
        error={false}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("definition").map((d) => d.textContent)).toEqual([
      "0",
      "0",
      "0",
      "0",
    ]);
  });

  it("tải / lỗi", () => {
    const { rerender } = render(
      <TodayStats today={undefined} loading error={false} onRetry={vi.fn()} />,
    );
    expect(screen.getByTestId("today-skeleton")).toBeTruthy();
    rerender(<TodayStats today={undefined} loading={false} error onRetry={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("Không tải được số đơn hôm nay");
    expect(screen.getByRole("heading", { level: 2, name: "Hôm nay" })).toBeTruthy();
  });
});

describe("TC-135 Sắp diễn ra", () => {
  it("dòng là link tới chi tiết đơn; Xem tất cả giữ cụm", () => {
    render(
      <UpcomingList
        today={todayData()}
        venueId={3}
        loading={false}
        error={false}
        onRetry={vi.fn()}
      />,
    );
    const list = screen.getByRole("list");
    const link = within(list).getByRole("link");
    expect(link.getAttribute("href")).toBe("/admin/bookings?bookingId=123");
    expect(link.textContent).toContain("18:00 – 19:30");
    expect(link.textContent).toContain("Cụm Ánh Dương – Sân 1");
    expect(link.textContent).toContain("Nguyễn Văn An");
    expect(screen.getByRole("link", { name: "Xem tất cả" }).getAttribute("href")).toBe(
      "/admin/bookings?from=2026-11-26&to=2026-11-26&venueId=3",
    );
  });

  it("tất cả cụm: Xem tất cả không có venueId", () => {
    render(
      <UpcomingList
        today={todayData()}
        venueId={null}
        loading={false}
        error={false}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByRole("link", { name: "Xem tất cả" }).getAttribute("href")).toBe(
      "/admin/bookings?from=2026-11-26&to=2026-11-26",
    );
  });

  it("rỗng → câu hướng dẫn", () => {
    render(
      <UpcomingList
        today={todayData({ upcoming: [] })}
        venueId={null}
        loading={false}
        error={false}
        onRetry={vi.fn()}
      />,
    );
    // wave2 điểm 5: một dòng + link lịch ngày mai (hôm nay Thứ Năm 26/11 → ngày mai 27/11, tuần 23/11)
    expect(screen.getByText(/Không còn đơn nào hôm nay/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Xem lịch ngày mai" }).getAttribute("href")).toBe(
      "/admin/calendar?week=2026-11-23&day=2026-11-27",
    );
    expect(document.querySelector(".border-dashed")).toBeNull();
  });

  it("lỗi API today → cùng câu lỗi khối Hôm nay, không có Xem tất cả", () => {
    render(
      <UpcomingList today={undefined} venueId={null} loading={false} error onRetry={vi.fn()} />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Không tải được số đơn hôm nay");
    expect(screen.queryByRole("link", { name: "Xem tất cả" })).toBeNull();
  });

  it("đang tải: 5 dòng skeleton", () => {
    render(
      <UpcomingList today={undefined} venueId={null} loading error={false} onRetry={vi.fn()} />,
    );
    expect(screen.getByTestId("upcoming-skeleton").children).toHaveLength(5);
  });
});
