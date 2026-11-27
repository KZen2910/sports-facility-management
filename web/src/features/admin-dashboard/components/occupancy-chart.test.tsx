// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { occupancyData } from "../fixtures";
import type { DashboardOccupancy } from "../types";
import { OccupancyChart } from "./occupancy-chart";

// admin-dashboard TC-136 (bắt buộc, biểu đồ tự vẽ), TC-137 (bảng thay thế), TC-138 (một DOM hai
// hướng), TC-139 (rỗng / không sân / tải / lỗi).

afterEach(cleanup);

type Props = Parameters<typeof OccupancyChart>[0];
const props = (overrides: Partial<Props> = {}): Props => ({
  occupancy: occupancyData(),
  loading: false,
  error: false,
  stale: false,
  onRetry: vi.fn(),
  ...overrides,
});

const chartItems = () => within(screen.getByTestId("occupancy-chart")).getAllByRole("listitem");
const itemFor = (label: string) => {
  const item = chartItems().find((li) => li.textContent?.startsWith(label));
  if (!item) throw new Error(`Không có khung ${label}`);
  return item;
};

describe("TC-136 biểu đồ lấp đầy", () => {
  it("figure + figcaption, mỗi khung có chữ thật giờ và %", () => {
    render(<OccupancyChart {...props()} />);
    const figure = screen.getByRole("figure");
    expect(within(figure).getByText(/^Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất/)).toBeTruthy();
    expect(figure.querySelector("figcaption")?.textContent).toBe(
      "Tỷ lệ lấp đầy theo khung giờ, 7 ngày gần nhất (20/11 – 26/11)",
    );
    expect(chartItems()).toHaveLength(16);
    expect(itemFor("18:00").textContent).toBe("18:0075%18:00 · 75% · 630/840 phút");
  });

  it("Vắng theo % đã làm tròn: 29% có, 30% không, 0% có, Đóng cửa không", () => {
    render(<OccupancyChart {...props()} />);
    expect(itemFor("09:00").textContent).toContain("29% Vắng");
    expect(itemFor("10:00").textContent).not.toContain("Vắng");
    expect(itemFor("11:00").textContent).toContain("0% Vắng");
    const closed = itemFor("12:00");
    expect(closed.textContent).toContain("Đóng cửa");
    expect(closed.textContent).not.toContain("Vắng");
    expect(closed.textContent).toContain("12:00 · Đóng cửa");
    expect(within(closed).queryByTestId("occupancy-bar")).toBeNull();
  });

  it("thanh màu aria-hidden, dùng token theme, không vượt 100%", () => {
    render(<OccupancyChart {...props()} />);
    const bars = screen.getAllByTestId("occupancy-bar");
    expect(bars).toHaveLength(15);
    for (const bar of bars) {
      expect(bar.closest("[aria-hidden='true']")).not.toBeNull();
      const rate = Number.parseFloat(bar.style.getPropertyValue("--rate"));
      expect(rate).toBeGreaterThanOrEqual(0);
      expect(rate).toBeLessThanOrEqual(100);
      expect(bar.className).toMatch(/bg-chart-1\b/);
      expect(bar.className).not.toContain("bg-chart-4");
      expect(bar.getAttribute("style")).not.toMatch(/#|rgb/);
    }
    // Khung vắng nhạt hơn khung thường (không dùng cam, đợt 2 ui-polish)
    expect(within(itemFor("09:00")).getByTestId("occupancy-bar").className).toContain(
      "bg-chart-1/35",
    );
    // Khung 19:00 (100%) là cao điểm: đậm; khung thường nhạt hơn
    expect(within(itemFor("19:00")).getByTestId("occupancy-bar").className).toMatch(
      /bg-chart-1(\s|$)/,
    );
    expect(within(itemFor("18:00")).getByTestId("occupancy-bar").className).toContain(
      "bg-chart-1/60",
    );
  });

  it("kẹp dữ liệu lỗi > 100%", () => {
    const data = occupancyData({
      hours: [{ hour: 18, label: "18:00", bookedMinutes: 900, capacityMinutes: 840, rate: 140 }],
    });
    render(<OccupancyChart {...props({ occupancy: data })} />);
    expect(screen.getByTestId("occupancy-bar").style.getPropertyValue("--rate")).toBe("100%");
  });

  it("Lấp đầy trung bình + chú thích Vắng bằng chữ", () => {
    render(<OccupancyChart {...props()} />);
    expect(screen.getByText("Lấp đầy trung bình 42%")).toBeTruthy();
    expect(screen.getByText("Vắng (dưới 30%)")).toBeTruthy();
  });

  it("đổi khoảng giữ dữ liệu cũ: mờ + aria-busy", () => {
    render(<OccupancyChart {...props({ stale: true })} />);
    const section = screen.getByRole("region", { name: "Tỷ lệ lấp đầy" });
    expect(section.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByTestId("occupancy-chart").closest(".opacity-60")).not.toBeNull();
  });
});

describe("TC-137 bảng thay thế", () => {
  it("nút aria-expanded false → true → false, bảng đúng cột và số", () => {
    render(<OccupancyChart {...props()} />);
    const button = screen.getByRole("button", { name: "Xem dạng bảng" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("table")).toBeNull();

    fireEvent.click(button);
    const hide = screen.getByRole("button", { name: "Ẩn bảng" });
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    const table = screen.getByRole("table");
    expect(table.querySelector("caption")?.textContent).toContain("Tỷ lệ lấp đầy theo khung giờ");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => [th.textContent, th.getAttribute("scope")]),
    ).toEqual([
      ["Khung giờ", "col"],
      ["Đã đặt (giờ)", "col"],
      ["Sức chứa (giờ)", "col"],
      ["Tỷ lệ", "col"],
    ]);
    const row18 = within(table).getByRole("rowheader", { name: "18:00" }).closest("tr");
    expect(Array.from(row18?.querySelectorAll("td") ?? []).map((td) => td.textContent)).toEqual([
      "10,5",
      "14",
      "75%",
    ]);
    const row09 = within(table).getByRole("rowheader", { name: "09:00" }).closest("tr");
    expect(row09?.textContent).toContain("29% (Vắng)");
    const row12 = within(table).getByRole("rowheader", { name: "12:00" }).closest("tr");
    expect(row12?.textContent).toContain("Đóng cửa");

    fireEvent.click(hide);
    expect(
      screen.getByRole("button", { name: "Xem dạng bảng" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("TC-138 một DOM hai hướng", () => {
  it("một <ul>; thanh ngang mặc định, cột dọc từ lg", () => {
    render(<OccupancyChart {...props()} />);
    const ul = screen.getByTestId("occupancy-chart");
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(ul.className).toContain("flex-col");
    expect(ul.className).toContain("lg:flex-row");
    expect(ul.className).toContain("lg:items-end");
    const bar = within(itemFor("18:00")).getByTestId("occupancy-bar");
    expect(bar.className).toContain("w-(--rate)");
    expect(bar.className).toContain("lg:h-(--rate)");
    // "Vắng" chỉ cho trình đọc màn hình; dưới 1024px hiện vòng rỗng (hình, không chỉ màu)
    const vang = within(itemFor("09:00")).getByText("Vắng", { exact: false });
    expect(vang.className).toContain("sr-only");
    expect(within(itemFor("09:00")).getByTestId("low-mark").className).toContain("lg:hidden");
    expect(within(itemFor("18:00")).queryByTestId("low-mark")).toBeNull();
  });

  it('nhãn giờ cột dọc không bao giờ mở lại ":00" theo khổ màn hình (chống chồng nhãn ở 1920px)', () => {
    render(<OccupancyChart {...props()} />);
    const item = itemFor("18:00");
    // Trình đọc màn hình vẫn đọc đủ "18:00"
    expect(item.textContent?.startsWith("18:00")).toBe(true);
    const suffix = within(item).getByTestId("hour-suffix");
    expect(suffix.textContent).toBe(":00");
    // Thanh ngang (< lg) hiện đủ, cột dọc (lg trở lên) chỉ hiện "18" ở MỌI chiều rộng
    expect(suffix.className.split(/\s+/)).toEqual(["lg:sr-only"]);
    const source = readFileSync(
      join(process.cwd(), "src/features/admin-dashboard/components/occupancy-chart.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/(xl|2xl|3xl):not-sr-only/);
  });

  it("render server và client cùng HTML (không đo window)", () => {
    // Hydrate HTML của server: lệch markup thì React báo lỗi qua console.error
    const element = <OccupancyChart {...props()} />;
    const container = document.createElement("div");
    container.innerHTML = renderToString(element);
    document.body.appendChild(container);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(element, { container, hydrate: true });
    const calls = consoleError.mock.calls;
    consoleError.mockRestore();
    expect(calls).toEqual([]);
    expect(container.querySelectorAll("[data-testid='occupancy-chart'] > li")).toHaveLength(16);
  });

  it("không đọc window.innerWidth / matchMedia (quét tĩnh)", () => {
    const source = readFileSync(
      join(process.cwd(), "src/features/admin-dashboard/components/occupancy-chart.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/innerWidth|matchMedia|useMediaQuery/);
  });
});

describe("TC-139 rỗng / không sân / tải / lỗi", () => {
  it("chưa có đơn: đủ cột 0% + câu rỗng + trung bình 0%", () => {
    const empty: DashboardOccupancy = occupancyData({
      hasBookings: false,
      hours: occupancyData().hours.map((h) => ({
        ...h,
        bookedMinutes: 0,
        rate: h.rate === null ? null : 0,
      })),
      total: { bookedMinutes: 0, capacityMinutes: 9800, rate: 0 },
    });
    render(<OccupancyChart {...props({ occupancy: empty })} />);
    expect(chartItems()).toHaveLength(16);
    expect(screen.getByText("Chưa có đơn nào trong khoảng này")).toBeTruthy();
    expect(screen.getByText("Lấp đầy trung bình 0%")).toBeTruthy();
  });

  it("không sân con đang hoạt động: câu + link, ẩn trung bình", () => {
    const none = occupancyData({
      hasActiveCourts: false,
      activeCourtCount: 0,
      hasBookings: false,
      hours: [],
      total: { bookedMinutes: 0, capacityMinutes: 0, rate: null },
    });
    render(<OccupancyChart {...props({ occupancy: none })} />);
    expect(screen.getByText("Chưa có sân con đang hoạt động")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Quản lý cụm sân" }).getAttribute("href")).toBe(
      "/admin/venues",
    );
    expect(screen.queryByText(/Lấp đầy trung bình/)).toBeNull();
    expect(screen.queryByTestId("occupancy-chart")).toBeNull();
  });

  it("đang tải: 16 thanh skeleton; tiêu đề vẫn hiện", () => {
    render(<OccupancyChart {...props({ occupancy: undefined, loading: true })} />);
    expect(screen.getByTestId("occupancy-skeleton").children).toHaveLength(16);
    expect(screen.getByRole("heading", { name: "Tỷ lệ lấp đầy" })).toBeTruthy();
    // Ô Khoảng đã chuyển lên đầu trang (wave2 điểm 2)
    expect(screen.queryByRole("combobox", { name: "Khoảng" })).toBeNull();
  });

  it("lỗi: câu riêng + Thử lại", () => {
    const onRetry = vi.fn();
    render(<OccupancyChart {...props({ occupancy: undefined, error: true, onRetry })} />);
    expect(screen.getByRole("alert").textContent).toContain("Không tải được tỷ lệ lấp đầy");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("wave2 điểm 3, 8, 10: dễ đọc, tooltip bàn phím, vạch Bây giờ", () => {
  it("đường kẻ mờ 25 / 50 / 75 / 100% (aria-hidden)", () => {
    render(<OccupancyChart {...props()} />);
    const grid = screen.getByTestId("occupancy-grid");
    expect(grid.getAttribute("aria-hidden")).toBe("true");
    expect(grid.textContent).toBe("100%75%50%25%");
  });

  it("cột cao nhất có nhãn Cao điểm; chỉ một khung", () => {
    render(<OccupancyChart {...props()} />);
    const peaks = chartItems().filter((li) => li.hasAttribute("data-peak"));
    expect(peaks).toHaveLength(1);
    expect(peaks[0].textContent).toContain("19:00");
    expect(peaks[0].textContent).toContain("Cao điểm");
    expect(screen.getByText("Cao điểm", { selector: "p" })).toBeTruthy();
    // % khác nhạt đi, % cao điểm đậm
    expect(within(peaks[0]).getByText("100%").parentElement?.className).toContain("font-semibold");
    expect(within(itemFor("18:00")).getByText("75%").parentElement?.className).toContain(
      "text-muted-foreground",
    );
  });

  it("mỗi khung là một điểm Tab và có tooltip mô tả (rê chuột hoặc focus)", () => {
    render(<OccupancyChart {...props()} />);
    const item = itemFor("18:00");
    expect(item.getAttribute("tabindex")).toBe("0");
    const tooltip = within(item).getByRole("tooltip");
    expect(item.getAttribute("aria-describedby")).toBe(tooltip.id);
    expect(tooltip.textContent).toBe("18:00 · 75% · 630/840 phút");
    // Hiện bằng cả hover và focus-visible, không chỉ hover
    expect(tooltip.className).toContain("lg:group-hover:block");
    expect(tooltip.className).toContain("lg:group-focus-visible:block");
    expect(item.className).toContain("group");
    item.focus();
    expect(document.activeElement).toBe(item);
  });

  it("vạch Bây giờ chỉ khi khoảng kết thúc hôm nay và giờ hiện tại có trong biểu đồ", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      // 18:30 VN ngày 26/11/2026 = 11:30Z
      vi.setSystemTime(new Date("2026-11-26T11:30:00.000Z"));
      render(<OccupancyChart {...props()} />);
      expect(screen.getByTestId("now-line").textContent).toBe("Bây giờ");
      expect(itemFor("18:00").textContent).toContain("Bây giờ");
      expect(itemFor("17:00").textContent).not.toContain("Bây giờ");
      cleanup();
      // Khoảng kết thúc 26/11 nhưng hôm nay là 27/11 → không có vạch
      vi.setSystemTime(new Date("2026-11-27T11:30:00.000Z"));
      render(<OccupancyChart {...props()} />);
      expect(screen.queryByTestId("now-line")).toBeNull();
      cleanup();
      // Ngoài giờ có trong biểu đồ (03:00 VN, biểu đồ từ 06:00) → không có vạch
      vi.setSystemTime(new Date("2026-11-25T20:00:00.000Z"));
      render(<OccupancyChart {...props()} />);
      expect(screen.queryByTestId("now-line")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("cột mọc lên bằng CSS (tắt khi giảm chuyển động trong globals.css), không dùng JS", () => {
    render(<OccupancyChart {...props()} />);
    const bar = within(itemFor("18:00")).getByTestId("occupancy-bar");
    expect(bar.className).toContain("bar-grow-x");
    expect(bar.className).toContain("lg:bar-grow-y");
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    for (const axis of ["x", "y"]) {
      expect(css).toMatch(
        new RegExp(
          `@utility bar-grow-${axis} \\{\\s*@media \\(prefers-reduced-motion: no-preference\\)`,
        ),
      );
    }
  });
});
