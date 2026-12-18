// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSport } from "@/lib/ball-sport";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "@/lib/theme";
import { ThemeToggle } from "./theme-toggle";

let systemDark = false;

beforeEach(() => {
  systemDark = false;
  resetSport();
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

  it("bóng: bấm là đổi môn theo vòng (bóng đá → pickleball → cầu lông → bóng đá), bóng aria-hidden", () => {
    const { container } = render(<ThemeToggle />);
    const sport = () => container.querySelector(".tp-ball")?.getAttribute("data-sport");
    expect(sport()).toBe("football");
    fireEvent.click(toggle());
    expect(sport()).toBe("pickleball");
    fireEvent.click(toggle());
    expect(sport()).toBe("badminton");
    fireEvent.click(toggle());
    expect(sport()).toBe("football");
    expect(container.querySelector(".tt-frame")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("không có vùng aria-live; tên đọc được luôn là 'Giao diện tối' dù đổi môn", () => {
    const { container } = render(<ThemeToggle />);
    fireEvent.click(toggle());
    expect(container.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
    expect(toggle().textContent).toBe("");
    expect(toggle().getAttribute("aria-label")).toBe("Giao diện tối");
  });

  it("nhận className và giữ lớp tt-root", () => {
    render(<ThemeToggle className="max-sm:hidden" />);
    expect(toggle().className).toBe("tt-root max-sm:hidden");
  });

  it("CSS sân mini: giảm chuyển động tắt transition / animation; bóng lăn bằng transform", () => {
    const css = readFileSync(join(__dirname, "theme-toggle.css"), "utf8");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[^{]*\{[^}]*\.tp-pill \*/);
    expect(css).toContain("transition: none !important");
    expect(css).toContain("animation: none !important");
    expect(css).toMatch(/html\.dark \.tp-ball \{\s*transform: translateX\(/);
    expect(css).not.toMatch(/transition:[^;]*\b(left|top|width|height|margin)\b/);
  });

  it("có mùa → nút Noel cũ nguyên trạng; không mùa → sân mini (chọn bằng CSS theo html[data-season])", () => {
    const css = readFileSync(join(__dirname, "theme-toggle.css"), "utf8");
    expect(css).toContain("html[data-season] .tt-root > .tp-frame");
    expect(css).toContain("html:not([data-season]) .tt-root > .tt-frame");
    // luật cũ của nút Noel còn nguyên
    expect(css).toContain('html:not([data-season="noel"]) .tt-noel');
    expect(css).toContain("0.001ms");
    // ẩn ở header dưới 640px phải bằng luật CSS thường (display của .tt-root không bị utilities ghi đè)
    expect(css).toMatch(
      /@media \(width < 40rem\)\s*\{\s*\.tt-root\.tt-hide-sm\s*\{\s*visibility: hidden;/,
    );
    const { container } = render(<ThemeToggle />);
    // markup Noel cũ còn đủ lớp cho spec seasonal-themes / noel-nang-cao
    for (const cls of [
      ".tt-frame",
      ".tt-pill",
      ".tt-sky",
      ".tt-night",
      ".tt-thumb",
      ".tt-noel",
      ".tt-flake",
    ]) {
      expect(container.querySelector(cls), cls).not.toBeNull();
    }
    // sân mini không có trang trí Noel nào
    expect(container.querySelector(".tp-frame .tt-noel, .tp-frame .tt-flake")).toBeNull();
    // đúng một switch, hai khung cùng aria-hidden
    expect(container.querySelectorAll('[role="switch"]').length).toBe(1);
    expect(container.querySelector(".tt-frame")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector(".tp-frame")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("TC-605: luật cũ của nút Noel trong globals.css còn; Noel Tối vẫn dùng html.dark; sân mini có thời lượng 500ms", () => {
    const globals = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
    expect(globals).toContain("html[data-season] .tt-root *");
    const css = readFileSync(join(__dirname, "theme-toggle.css"), "utf8");
    expect(css).toContain("html.dark .tt-thumb");
    expect(css).toContain("html.dark .tt-night");
    expect(css).toContain("--roll: 500ms");
    expect(css).toMatch(/\.tp-ball \{[^}]*transition: transform var\(--roll\)/);
    // hai khung cùng kích thước nên đổi theo mùa không gây CLS
    expect(css).toMatch(/\.tt-frame \{[^}]*width: calc\(176px \* var\(--s\)\)/);
    expect(css).toMatch(/\.tp-frame \{[^}]*width: calc\(176px \* var\(--s\)\)/);
  });

  it("TC-599/600: Noel và sân mini chỉ là hình; vòng focus ở .tt-root dùng chung cho cả hai", () => {
    const css = readFileSync(join(__dirname, "theme-toggle.css"), "utf8");
    expect(css).toMatch(/\.tt-root:focus-visible \{\s*outline: 2px solid var\(--ring\)/);
    const { container } = render(<ThemeToggle />);
    expect(container.querySelectorAll("button").length).toBe(1);
    expect(container.querySelectorAll("[aria-hidden='true']").length).toBeGreaterThanOrEqual(2);
  });

  it("chỉ hai trạng thái Sáng / Tối và khoá lưu cũ; THEME_INIT_SCRIPT không đổi", () => {
    render(<ThemeToggle />);
    fireEvent.click(toggle());
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
    expect(THEME_INIT_SCRIPT).toContain("dark");
  });
});

describe("ThemeToggle: Tết (tet-theme FE-6)", () => {
  const css = readFileSync(join(__dirname, "theme-toggle.css"), "utf8");

  it("TC-1545 nhóm .tt-tet có cành mai (Sáng) và đèn lồng (Tối), toàn bộ aria-hidden trong khung hình; không còn nhóm Noel khi Tết", () => {
    const { container } = render(<ThemeToggle />);
    // Hai <span> rỗng (hình là background data-URI trong CSS, 0 byte JS), nằm trong khung aria-hidden
    for (const name of ["tt-mai", "tt-lantern"]) {
      const el = container.querySelector(`.tt-tet.${name}`);
      expect(el, name).not.toBeNull();
      expect(el?.childElementCount).toBe(0);
      expect(el?.closest(".tt-frame")?.getAttribute("aria-hidden")).toBe("true");
    }
    expect(css).toMatch(/\.tt-mai \{[^}]*background-image: url\("data:image\/svg\+xml,/);
    expect(css).toMatch(/\.tt-lantern \{[^}]*background-image: url\("data:image\/svg\+xml,/);
    // Ẩn / hiện chỉ bằng CSS theo <html>: ngoài Tết ẩn; Sáng ẩn đèn lồng; Tối ẩn mai
    expect(css).toContain('html:not([data-season="tet"]) .tt-tet');
    expect(css).toMatch(
      /html\.dark \.tt-mai,\s*html:not\(\.dark\) \.tt-lantern\s*\{\s*display: none/,
    );
    // Trang trí Noel ẩn khi mùa không phải Noel (gồm Tết)
    expect(css).toContain('html:not([data-season="noel"]) .tt-noel');
    expect(container.querySelector(".tp-frame .tt-tet")).toBeNull();
  });

  it("TC-1545 nhãn, vai trò và kích thước nút không đổi; nhóm Tết tĩnh, không animation", () => {
    render(<ThemeToggle />);
    const button = toggle();
    expect(button.getAttribute("aria-label")).toBe("Giao diện tối");
    expect(button.getAttribute("role")).toBe("switch");
    expect(button.className).toBe("tt-root");
    expect(css).toMatch(/\.tt-frame \{[^}]*width: calc\(176px \* var\(--s\)\)/);
    const tetRules =
      css.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^}]*\.tt-(tet|mai|lantern)[^{]*\{[^}]*\}/g) ??
      [];
    for (const rule of tetRules) expect(rule).not.toMatch(/animation|transition/);
  });
});
