// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeekView } from "./week-view";

// Tab ngày ở màn hẹp (axe label-content-name-mismatch, 375px): tên đọc phải chứa chữ hiển thị "T2"
// (không dùng aria-label "Thứ 2" che mất chữ trên nút), trình đọc màn hình vẫn nghe "Thứ 2".

afterEach(cleanup);

function setup() {
  const onDayChange = vi.fn();
  render(
    <WeekView days={[]} day={1} onDayChange={onDayChange} onEdit={vi.fn()} onCopy={vi.fn()} />,
  );
  return { onDayChange };
}

describe("WeekView – tab ngày", () => {
  it("7 tab, tên đọc bắt đầu bằng chữ hiển thị và có tên đầy đủ của ngày", () => {
    setup();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "T2 (Thứ 2)",
      "T3 (Thứ 3)",
      "T4 (Thứ 4)",
      "T5 (Thứ 5)",
      "T6 (Thứ 6)",
      "T7 (Thứ 7)",
      "CN (Chủ nhật)",
    ]);
    for (const tab of tabs) expect(tab.hasAttribute("aria-label")).toBe(false);
    // Phần tên đầy đủ chỉ cho trình đọc màn hình
    expect(tabs[0].querySelector(".sr-only")?.textContent).toBe(" (Thứ 2)");
  });

  it("tìm được tab theo tên đọc 'T2' và 'Thứ 2'", () => {
    setup();
    expect(screen.getByRole("tab", { name: /^T2\b/ })).toBe(
      screen.getByRole("tab", { name: /Thứ 2/ }),
    );
    expect(screen.getByRole("tab", { name: /^T2/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("chọn tab CN → onDayChange(0)", () => {
    const { onDayChange } = setup();
    const tab = screen.getByRole("tab", { name: /^CN/ });
    // Radix Tabs đổi tab khi mousedown (nút chuột trái)
    fireEvent.mouseDown(tab, { button: 0 });
    expect(onDayChange).toHaveBeenCalledWith(0);
  });
});
