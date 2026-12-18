// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEASON_CONFIG_ELEMENT_ID, SEASON_CSS_LINK_ID } from "@/lib/season-keys";
import { THEME_STORAGE_KEY } from "@/lib/theme";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("./season-snow", () => ({ default: () => null }));

import { SeasonEffects } from "./season-effects";

// Lỗi hydration (đồng hồ máy lệch giờ server, extension) làm React dựng lại cây gốc và xoá thuộc tính
// của <html> do script <head> gắn. SeasonEffects phải gắn lại khi mount.

const html = document.documentElement;
const noel = (over: Record<string, unknown> = {}) => ({
  id: "noel",
  mode: "ON",
  scope: "SITE_FX",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 6 },
  priority: 1,
  ...over,
});

const tetOff = { id: "tet", mode: "OFF", scope: "TOGGLE", priority: 0, calendar: "LUNAR" };

function embed(value: unknown) {
  const el = document.createElement("script");
  el.type = "application/json";
  el.id = SEASON_CONFIG_ELEMENT_ID;
  el.textContent = JSON.stringify(value);
  document.body.appendChild(el);
}

beforeEach(() => {
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  html.classList.remove("dark");
  html.style.colorScheme = "";
  document.body.innerHTML = "";
  document.getElementById(SEASON_CSS_LINK_ID)?.remove();
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SeasonEffects gắn lại thuộc tính <html> khi mount", () => {
  it("thuộc tính mùa bị xoá → gắn lại từ JSON nhúng, kèm link CSS", () => {
    embed([noel()]);
    render(<SeasonEffects />);
    expect(html.getAttribute("data-season")).toBe("noel");
    expect(html.getAttribute("data-season-scope")).toBe("site_fx");
    expect(html.getAttribute("data-season-area")).toBe("public");
    expect(document.getElementById(SEASON_CSS_LINK_ID)).not.toBeNull();
  });

  it("xem trước trong tab thắng cấu hình đã nhúng", () => {
    embed([noel({ mode: "OFF" })]);
    sessionStorage.setItem("sfc-season-preview", JSON.stringify({ id: "noel", scope: "SITE" }));
    render(<SeasonEffects />);
    expect(html.getAttribute("data-season-scope")).toBe("site");
    expect(html.hasAttribute("data-season-preview")).toBe(true);
  });

  it("script <head> đã gắn thì giữ nguyên, không đọc lại JSON", () => {
    embed([noel({ scope: "SITE_FX" })]);
    html.setAttribute("data-season", "noel");
    html.setAttribute("data-season-scope", "toggle");
    render(<SeasonEffects />);
    expect(html.getAttribute("data-season-scope")).toBe("toggle");
  });

  it("OFF: không gắn data-season", () => {
    // Tết cũng TẮT: không thì Tết "Tự động" mặc định hiện trong 30/01–12/02 (test không phụ thuộc ngày chạy)
    embed([noel({ mode: "OFF" }), tetOff]);
    render(<SeasonEffects />);
    expect(html.hasAttribute("data-season")).toBe(false);
  });

  it("lớp dark bị xoá → gắn lại theo lựa chọn Tối đã lưu", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    embed([noel()]);
    render(<SeasonEffects />);
    expect(html.classList.contains("dark")).toBe(true);
    expect(html.style.colorScheme).toBe("dark");
  });

  it("lựa chọn Sáng: không có lớp dark", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    html.classList.add("dark");
    render(<SeasonEffects />);
    expect(html.classList.contains("dark")).toBe(false);
  });
});
