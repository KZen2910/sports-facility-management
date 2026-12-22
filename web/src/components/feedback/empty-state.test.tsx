// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state";

// Đợt 4, mục 4.6: EmptyState có hình minh hoạ SVG (aria-hidden), không còn khung viền đứt.

afterEach(cleanup);

describe("EmptyState", () => {
  it("câu chính, hướng dẫn và nút hành động", () => {
    render(
      <EmptyState
        title="Bạn chưa có đơn sắp tới"
        description="Tìm sân trống và đặt sân chỉ trong vài bước."
        action={<button type="button">Tìm sân</button>}
      />,
    );
    expect(screen.getByText("Bạn chưa có đơn sắp tới")).toBeTruthy();
    expect(screen.getByText("Tìm sân trống và đặt sân chỉ trong vài bước.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tìm sân" })).toBeTruthy();
  });

  it("hình mặc định là 'general'; hình bị ẩn khỏi trình đọc màn hình", () => {
    const { container } = render(<EmptyState title="Rỗng" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-illustration")).toBe("general");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("focusable")).toBe("false");
  });

  it.each(["calendar", "search", "tasks", "general"] as const)("hình %s", (name) => {
    const { container } = render(<EmptyState illustration={name} title="Rỗng" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-illustration")).toBe(name);
    expect(svg?.querySelectorAll("path, rect, circle").length).toBeGreaterThan(2);
  });

  it("không có khung viền đứt, không có mô tả / nút khi không truyền", () => {
    const { container } = render(<EmptyState title="Rỗng" />);
    expect(container.innerHTML).not.toContain("border-dashed");
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });
});

describe("noel-nang-cao EmptyState season (TC-556)", () => {
  it("season gắn data-season-deco=empty-<tên>; không prop thì không có", () => {
    const { container, rerender } = render(<EmptyState title="Rỗng" />);
    expect(container.querySelector("[data-season-deco]")).toBeNull();
    rerender(<EmptyState title="Rỗng" season="otter-gift" />);
    expect(container.querySelector('[data-season-slot="empty-otter-gift"]')).toBeTruthy();
    rerender(<EmptyState title="Rỗng" season="gift" />);
    expect(container.querySelector('[data-season-slot="empty-gift"]')).toBeTruthy();
    expect(screen.getByText("Rỗng")).toBeTruthy();
  });
});

describe("TC-1575 trạng thái rỗng chủ đề Tết", () => {
  it("tet: có span trang trí ẩn và dòng gợi ý chữ thật; không tet: không có", () => {
    const { container, rerender } = render(<EmptyState title="Không có sân" tet />);
    expect(
      container.querySelector("[data-season-deco='empty-tet']")?.getAttribute("aria-hidden"),
    ).toBe("true");
    expect(container.querySelector("[data-season-part='tet']")?.textContent).toContain(
      "Chọn môn và giờ",
    );
    rerender(<EmptyState title="Không có sân" />);
    expect(container.querySelector("[data-season-deco='empty-tet']")).toBeNull();
    expect(container.querySelector("[data-season-part='tet']")).toBeNull();
  });
});
