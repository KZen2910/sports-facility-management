// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActiveFilterChips } from "./active-filter-chips";

// wave5 2.4: chip bộ lọc có ✕ (aria-label), nút xoá tất cả, không hiện khi không có lọc.

afterEach(cleanup);

const chips = [
  { key: "status", label: "Trạng thái: Đã xác nhận" },
  { key: "q", label: 'Khách: "an"' },
];

describe("ActiveFilterChips", () => {
  it("không có chip → không render gì", () => {
    const { container } = render(
      <ActiveFilterChips chips={[]} onRemove={() => {}} onClearAll={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("mỗi chip có nút Bỏ lọc <chip>; bấm gọi onRemove đúng key", () => {
    const onRemove = vi.fn();
    render(<ActiveFilterChips chips={chips} onRemove={onRemove} onClearAll={() => {}} />);
    expect(screen.getByRole("group", { name: "Bộ lọc đang áp dụng" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ lọc Trạng thái: Đã xác nhận" }));
    expect(onRemove).toHaveBeenCalledWith("status");
  });

  it("nút xoá tất cả dùng chữ mặc định hoặc chữ truyền vào", () => {
    const onClearAll = vi.fn();
    const { rerender } = render(
      <ActiveFilterChips chips={chips} onRemove={() => {}} onClearAll={onClearAll} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Xoá tất cả bộ lọc" }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
    rerender(
      <ActiveFilterChips
        chips={chips}
        onRemove={() => {}}
        onClearAll={onClearAll}
        clearLabel="Xoá lọc"
      />,
    );
    expect(screen.getByRole("button", { name: "Xoá lọc" })).toBeTruthy();
  });
});
