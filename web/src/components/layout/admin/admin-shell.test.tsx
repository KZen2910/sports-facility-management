// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));

import { AdminShell } from "./admin-shell";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  document.cookie = "sfc-sidebar=; Max-Age=0; Path=/";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const aside = () => document.querySelector('[data-season-slot="sidebar"]') as HTMLElement;

describe("AdminShell – sidebar thu gọn", () => {
  it("mặc định mở rộng 240px, nút 'Thu gọn menu' aria-expanded=true trỏ tới nav", () => {
    render(<AdminShell>nội dung</AdminShell>);
    expect(aside().className).toContain("w-60");
    expect(aside().hasAttribute("data-collapsed")).toBe(false);
    const button = screen.getByRole("button", { name: "Thu gọn menu" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-controls")).toBe("admin-sidebar-nav");
    expect(document.getElementById("admin-sidebar-nav")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Chính sách" })).toBeTruthy();
  });

  it("initialCollapsed (từ cookie ở server): dựng ngay 64px, ẩn link chính sách (TC-585)", () => {
    render(<AdminShell initialCollapsed>nội dung</AdminShell>);
    expect(aside().className).toContain("w-16");
    expect(aside().hasAttribute("data-collapsed")).toBe(true);
    expect(aside().getAttribute("data-season-slot")).toBe("sidebar");
    expect(screen.getByRole("button", { name: "Mở rộng menu" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(screen.queryByRole("navigation", { name: "Chính sách" })).toBeNull();
    // chỉ có một nav quản trị trong aside; link vẫn có tên
    expect(screen.getAllByRole("link", { name: "Đơn đặt sân" }).length).toBeGreaterThan(0);
  });

  it("bấm: đổi trạng thái, tên nút, ghi cookie sfc-sidebar (TC-586)", () => {
    const writes: string[] = [];
    vi.spyOn(document, "cookie", "set").mockImplementation((value) => {
      writes.push(value);
    });
    render(<AdminShell>nội dung</AdminShell>);
    fireEvent.click(screen.getByRole("button", { name: "Thu gọn menu" }));
    expect(aside().hasAttribute("data-collapsed")).toBe(true);
    expect(writes.at(-1)).toContain("sfc-sidebar=collapsed");
    fireEvent.click(screen.getByRole("button", { name: "Mở rộng menu" }));
    expect(aside().hasAttribute("data-collapsed")).toBe(false);
    expect(writes.at(-1)).toContain("Max-Age=0");
    expect(screen.getByRole("navigation", { name: "Chính sách" })).toBeTruthy();
  });

  it("ghi cookie lỗi: vẫn thu gọn trong phiên, không ném (TC-589)", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<AdminShell>nội dung</AdminShell>);
    fireEvent.click(screen.getByRole("button", { name: "Thu gọn menu" }));
    expect(aside().hasAttribute("data-collapsed")).toBe(true);
  });

  it("giá trị cookie không bao giờ được in ra HTML", () => {
    document.cookie = "sfc-sidebar=<script>x</script>; Path=/";
    const { container } = render(<AdminShell>nội dung</AdminShell>);
    expect(container.innerHTML).not.toContain("<script>x");
  });
});
