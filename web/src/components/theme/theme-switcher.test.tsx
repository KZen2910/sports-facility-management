// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { ThemeSwitcher } from "./theme-switcher";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ThemeSwitcher", () => {
  it("mặc định Theo hệ thống", () => {
    render(<ThemeSwitcher />);
    expect((screen.getByRole("radio", { name: "Theo hệ thống" }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("chọn Tối: gắn lớp dark và lưu localStorage", () => {
    render(<ThemeSwitcher />);
    fireEvent.click(screen.getByRole("radio", { name: "Tối" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect((screen.getByRole("radio", { name: "Tối" }) as HTMLInputElement).checked).toBe(true);
  });

  it("chọn Sáng sau Tối: bỏ lớp dark", () => {
    render(<ThemeSwitcher />);
    fireEvent.click(screen.getByRole("radio", { name: "Tối" }));
    fireEvent.click(screen.getByRole("radio", { name: "Sáng" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("localStorage không ghi được vẫn đổi giao diện", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    render(<ThemeSwitcher />);
    fireEvent.click(screen.getByRole("radio", { name: "Tối" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    vi.restoreAllMocks();
  });
});
