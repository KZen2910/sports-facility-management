// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { CostNotices, NOTICE_PREVIEW } from "./cost-notices";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1235 (AC-04.5, BR-13)
afterEach(cleanup);

describe("CostNotices (TC-1235)", () => {
  const notices = [
    { venueId: 4, venueName: "Cụm B", month: "2026-11", level: "warning" as const },
    { venueId: 4, venueName: "Cụm B", month: "2026-12", level: "info" as const },
  ];

  it("warning có chữ, biểu tượng ẩn và link Nhập chi phí đúng URL; info là nhãn trung tính", () => {
    const { container } = render(<CostNotices notices={notices} />);
    const [warning, info] = screen.getAllByRole("listitem");
    expect(warning.getAttribute("data-level")).toBe("warning");
    expect(warning.textContent).toContain(
      "Chưa nhập chi phí: Cụm B tháng 11/2026 – lợi nhuận có thể cao hơn thực tế",
    );
    expect(warning.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const links = screen.getAllByRole("link", { name: "Nhập chi phí" });
    expect(links[0].getAttribute("href")).toBe("/admin/analytics/expenses?month=2026-11&venueId=4");
    expect(info.textContent).toContain("Tháng 12/2026 chưa nhập chi phí");
    expect(info.className).not.toContain("destructive");
    expect(container.querySelectorAll("svg")).toHaveLength(2);
  });

  it("không có cảnh báo → không render gì; không lỗi axe", async () => {
    const { container, rerender } = render(<CostNotices notices={[]} />);
    expect(container.innerHTML).toBe("");
    rerender(<CostNotices notices={notices} />);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("N8: nhiều cảnh báo chỉ hiện 3 dòng đầu; 'Xem thêm n cảnh báo' mở / thu gọn có aria-expanded", () => {
    const many = Array.from({ length: 55 }, (_, i) => ({
      venueId: 1 + (i % 5),
      venueName: `Cụm ${i % 5}`,
      month: `2026-${String((i % 11) + 1).padStart(2, "0")}`,
      level: "warning" as const,
    }));
    render(<CostNotices notices={many} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(NOTICE_PREVIEW);
    const toggle = screen.getByRole("button", { name: "Xem thêm 52 cảnh báo" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getAllByRole("listitem")).toHaveLength(55);
    const less = screen.getByRole("button", { name: "Thu gọn cảnh báo" });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(less);
    expect(screen.getAllByRole("listitem")).toHaveLength(NOTICE_PREVIEW);
  });

  it("đúng 3 cảnh báo thì không có nút", () => {
    render(
      <CostNotices
        notices={Array.from({ length: 3 }, (_, i) => ({
          venueId: i + 1,
          venueName: "C",
          month: "2026-11",
          level: "warning" as const,
        }))}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
