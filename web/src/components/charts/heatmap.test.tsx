// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { Heatmap, heatStep, NO_DAYS_TEXT, type HeatDay } from "./heatmap";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1240, TC-1241 (AC-02.3, AC-02.7, QB-2)
const HOURS = [6, 7, 18];
const DAYS: HeatDay[] = [
  {
    dayOfWeek: 1,
    label: "Thứ Hai",
    dayCount: 2,
    cells: [
      { hour: 6, rate: null },
      { hour: 7, rate: 0 },
      { hour: 18, rate: 92 },
    ],
  },
  {
    dayOfWeek: 2,
    label: "Thứ Ba",
    dayCount: 0,
    cells: [
      { hour: 6, rate: null },
      { hour: 7, rate: null },
      { hour: 18, rate: null },
    ],
  },
  {
    dayOfWeek: 0,
    label: "Chủ nhật",
    dayCount: 1,
    cells: [
      { hour: 6, rate: null },
      { hour: 7, rate: 35 },
      { hour: 18, rate: 61 },
    ],
  },
];

afterEach(cleanup);

describe("Heatmap (TC-1240)", () => {
  it("heatStep chia 5 bậc; null / 0 không tô", () => {
    expect([null, 0, 1, 20, 21, 40, 41, 60, 61, 80, 81, 100].map(heatStep)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5,
    ]);
  });

  it("ô ghi % bằng chữ; Đóng cửa chỉ có chữ, không tô; hàng dayCount=0 ghi 'Không có ngày trong kỳ'", () => {
    render(<Heatmap hours={HOURS} days={DAYS} />);
    const desktop = screen.getByTestId("heatmap-desktop");
    const cells = within(desktop).getAllByTestId("heat-cell");
    // Thứ Hai: Đóng cửa, 0%, 92%; Chủ nhật: Đóng cửa, 35%, 61%
    expect(cells.map((c) => c.textContent)).toEqual([
      "Đóng cửa",
      "0%",
      "92%",
      "Đóng cửa",
      "35%",
      "61%",
    ]);
    expect(cells[0].getAttribute("data-step")).toBe("0");
    expect((cells[0] as HTMLElement).style.backgroundColor).toBe("");
    expect((cells[1] as HTMLElement).style.backgroundColor).toBe("");
    expect(cells[2].getAttribute("data-step")).toBe("5");
    expect((cells[2] as HTMLElement).style.backgroundColor).toContain("color-mix");
    expect(cells[4].getAttribute("data-step")).toBe("2");
    const noDays = within(desktop).getByTestId("no-days-row");
    expect(noDays.textContent).toBe(NO_DAYS_TEXT);
    expect((noDays as HTMLElement).style.backgroundColor).toBe("");
    // thứ tự hàng theo dữ liệu (Thứ Hai … Chủ nhật)
    expect(
      within(desktop)
        .getAllByRole("rowheader")
        .map((h) => h.textContent),
    ).toEqual(["Thứ Hai", "Thứ Ba", "Chủ nhật"]);
  });

  it("không lỗi axe", async () => {
    const { container } = render(<Heatmap hours={HOURS} days={DAYS} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("Heatmap nhánh điện thoại (TC-1241)", () => {
  it("ô chọn Thứ có label; đổi Thứ cập nhật thanh theo khung giờ", () => {
    render(<Heatmap hours={HOURS} days={DAYS} />);
    const mobile = screen.getByTestId("heatmap-mobile");
    const select = within(mobile).getByLabelText("Thứ") as HTMLSelectElement;
    expect(select.className).toContain("h-11");
    expect(within(mobile).getByText("92%")).toBeTruthy();
    fireEvent.change(select, { target: { value: "0" } });
    expect(within(mobile).getByText("35%")).toBeTruthy();
    expect(within(mobile).queryByText("92%")).toBeNull();
    fireEvent.change(select, { target: { value: "2" } });
    expect(within(mobile).getAllByText(NO_DAYS_TEXT).length).toBeGreaterThan(0);
  });
});
