// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { ThemeToggle } from "./theme-toggle";

let systemDark = false;

beforeEach(() => {
  systemDark = false;
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: systemDark,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const toggle = () => screen.getByRole("switch", { name: "Giao diện tối" });

describe("ThemeToggle", () => {
  it("là switch có tên tiếng Việt; đang sáng thì aria-checked=false", () => {
    render(<ThemeToggle />);
    expect(toggle().getAttribute("aria-checked")).toBe("false");
  });

  it("bấm: sang tối (lớp dark, lưu 'dark'); bấm lại: về sáng (lưu 'light')", () => {
    render(<ThemeToggle />);
    fireEvent.click(toggle());
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle());
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(toggle().getAttribute("aria-checked")).toBe("false");
  });

  it("đang Theo hệ thống (máy tối): hiện tối; bấm là chọn hẳn Sáng", () => {
    systemDark = true;
    document.documentElement.classList.add("dark"); // script trong <head> đã gắn
    render(<ThemeToggle />);
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle());
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("tab khác đổi giao diện (sự kiện storage) thì nút gạt đổi theo", () => {
    render(<ThemeToggle />);
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
    });
    expect(toggle().getAttribute("aria-checked")).toBe("true");
  });

  it("không tự tính mùa trong React: không đặt data-season trên nút (CSS theo <html>)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
    render(<ThemeToggle />);
    expect(toggle().hasAttribute("data-season")).toBe(false);
  });

  it("trang trí Noel nằm trong .tt-noel, bị ẩn bằng CSS theo html[data-season]", () => {
    const { container } = render(<ThemeToggle />);
    expect(container.querySelectorAll(".tt-noel").length).toBeGreaterThan(0);
    const css = readFileSync(join(__dirname, "theme-toggle.css"), "utf8");
    expect(css).toContain('html:not([data-season="noel"]) .tt-noel');
  });
});
