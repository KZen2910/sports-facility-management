// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => vi.stubGlobal("ResizeObserver", ResizeObserverStub));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DropdownMenu dùng chung (US-04)", () => {
  it("khung và mục có lớp chuyển động, chiều cao chạm và màu mục nguy hiểm", () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Mở</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Sửa</DropdownMenuItem>
          <DropdownMenuItem variant="destructive">Xoá</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const menu = screen.getByRole("menu");
    expect(menu.className).toContain("data-open:duration-150");
    expect(menu.className).toContain("data-closed:duration-100");
    expect(menu.className).toContain("motion-reduce:data-open:animate-none");
    expect(menu.className).toContain("rounded-xl");
    const items = screen.getAllByRole("menuitem");
    expect(items[0]?.className).toContain("min-h-11");
    expect(items[0]?.className).toContain("lg:min-h-9");
    expect(items[1]?.getAttribute("data-variant")).toBe("destructive");
    expect(items[1]?.className).toContain("text-destructive");
  });
});
