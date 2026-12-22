// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/bookings" }));

import { AdminNav } from "./admin-nav";
import { ADMIN_NAV } from "./nav-items";

afterEach(cleanup);

describe("AdminNav thu gọn (TC-583)", () => {
  it("mỗi link có tên truy cập đúng nhãn mục; mục đang mở giữ aria-current", () => {
    render(<AdminNav collapsed />);
    for (const item of ADMIN_NAV.filter((i) => !i.comingSoon)) {
      const link = screen.getByRole("link", { name: item.label });
      expect(link.getAttribute("href")).toBe(item.href);
    }
    const active = screen.getByRole("link", { name: "Đơn đặt sân" });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.className).toContain("bg-primary/10");
    // tet-nang-cao J (TC-1721): chỗ bám cho bông mai của mục đang chọn
    expect(active.className).toContain("relative");
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it("thu gọn: nhãn là sr-only; mở rộng: nhãn hiện", () => {
    const { rerender } = render(<AdminNav collapsed />);
    expect(screen.getByText("Cụm sân").className).toContain("sr-only");
    rerender(<AdminNav />);
    expect(screen.getByText("Cụm sân").className).not.toContain("sr-only");
  });

  it("vừa mở rộng: chữ hiện dần 200ms, có tắt khi giảm chuyển động", () => {
    render(<AdminNav animateLabels />);
    const label = screen.getByText("Cụm sân");
    expect(label.className).toContain("fade-in-0");
    expect(label.className).toContain("motion-reduce:animate-none");
    expect(label.style.animationDuration).toBe("200ms");
  });

  it("lần dựng đầu (không bấm) không có hiệu ứng chữ", () => {
    render(<AdminNav />);
    expect(screen.getByText("Cụm sân").className).toBe("");
  });

  it("nav nhận id để nút thu gọn trỏ aria-controls", () => {
    render(<AdminNav id="admin-sidebar-nav" collapsed />);
    expect(screen.getByRole("navigation", { name: "Menu quản trị" }).id).toBe("admin-sidebar-nav");
  });
});
