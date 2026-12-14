// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyticsTabs } from "./analytics-tabs";

// admin-analytics TC-1246: thanh tab có aria-label, aria-current, min-h-11
const pathname = vi.hoisted(() => ({ value: "/admin/analytics" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));
afterEach(cleanup);

describe("AnalyticsTabs (TC-1246)", () => {
  it("nav có tên; tab Thống kê đang mở; vùng bấm min-h-11", () => {
    pathname.value = "/admin/analytics";
    render(<AnalyticsTabs />);
    expect(screen.getByRole("navigation", { name: "Thống kê và chi phí" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Thống kê" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Chi phí" }).getAttribute("aria-current")).toBeNull();
    for (const link of screen.getAllByRole("link")) expect(link.className).toContain("min-h-11");
  });

  it("trang Chi phí: tab Chi phí đang mở", () => {
    pathname.value = "/admin/analytics/expenses";
    render(<AnalyticsTabs />);
    expect(screen.getByRole("link", { name: "Chi phí" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Thống kê" }).getAttribute("aria-current")).toBeNull();
  });
});
