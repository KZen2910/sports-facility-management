// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ pathname: "/", loads: 0 }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("./season-snow", () => {
  state.loads += 1;
  return { default: () => <div data-testid="snow" /> };
});

// Các ca ở đây đặt thuộc tính <html> bằng tay: tắt việc gắn lại khi mount (có test riêng ở
// season-effects.restore.test.tsx)
vi.mock("./season-runtime", async (orig) => ({
  ...(await orig<typeof import("./season-runtime")>()),
  applySeason: vi.fn(),
}));
vi.mock("./use-theme", async (orig) => ({
  ...(await orig<typeof import("./use-theme")>()),
  reapplyStoredTheme: vi.fn(),
}));

import { SeasonEffects } from "./season-effects";

const html = document.documentElement;
let reduced = false;
const listeners = new Set<() => void>();

function setHtml(attrs: { scope?: string; dark?: boolean }) {
  for (const a of [...html.attributes])
    if (a.name.startsWith("data-season")) html.removeAttribute(a.name);
  html.classList.toggle("dark", Boolean(attrs.dark));
  if (attrs.scope) {
    html.setAttribute("data-season", "noel");
    html.setAttribute("data-season-scope", attrs.scope);
  }
}

beforeEach(() => {
  state.pathname = "/";
  reduced = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") ? reduced : false,
    media: query,
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const snowCount = (c: HTMLElement) => c.querySelectorAll('[data-testid="snow"]').length;

describe("SeasonEffects (TC-367, 368, 370..372, 454)", () => {
  // Các ca KHÔNG nạp chạy trước: số lần nạp module tuyết phải còn 0
  it("không nạp khi toggle / site / ngoài mùa / sáng / admin / staff / giảm chuyển động", () => {
    const cases: [string, { scope?: string; dark?: boolean }, string?, boolean?][] = [
      ["toggle", { scope: "toggle", dark: true }],
      ["site", { scope: "site", dark: true }],
      ["ngoài mùa", { dark: true }],
      ["sáng", { scope: "site_fx", dark: false }],
      ["admin", { scope: "site_fx", dark: true }, "/admin/x"],
      ["staff", { scope: "site_fx", dark: true }, "/staff"],
      ["reduced", { scope: "site_fx", dark: true }, "/", true],
    ];
    for (const [, attrs, path = "/", red = false] of cases) {
      state.pathname = path;
      reduced = red;
      setHtml(attrs);
      const { container, unmount } = render(<SeasonEffects />);
      expect(snowCount(container)).toBe(0);
      unmount();
    }
    expect(state.loads).toBe(0);
  });

  it("nạp khi đủ 4 điều kiện; đổi từng điều kiện thì gỡ", async () => {
    setHtml({ scope: "site_fx", dark: true });
    const { container } = render(<SeasonEffects />);
    await vi.waitFor(() => expect(snowCount(container)).toBe(1));
    expect(state.loads).toBe(1);
    // TC-370 / TC-454: bỏ lớp dark → gỡ ngay
    await act(async () => html.classList.remove("dark"));
    await vi.waitFor(() => expect(snowCount(container)).toBe(0));
    await act(async () => html.classList.add("dark"));
    await vi.waitFor(() => expect(snowCount(container)).toBe(1));
    // TC-372: bật giảm chuyển động
    await act(async () => {
      reduced = true;
      listeners.forEach((cb) => cb());
    });
    await vi.waitFor(() => expect(snowCount(container)).toBe(0));
  });

  it("TC-371 chuyển sang /admin gỡ tuyết, về khu khách gắn lại; đồng bộ data-season-area", async () => {
    setHtml({ scope: "site_fx", dark: true });
    const { container, rerender } = render(<SeasonEffects />);
    await vi.waitFor(() => expect(snowCount(container)).toBe(1));
    state.pathname = "/admin/settings";
    rerender(<SeasonEffects />);
    expect(snowCount(container)).toBe(0);
    expect(html.getAttribute("data-season-area")).toBe("back");
    state.pathname = "/booking/new";
    rerender(<SeasonEffects />);
    await vi.waitFor(() => expect(snowCount(container)).toBe(1));
    expect(html.getAttribute("data-season-area")).toBe("public");
  });
});

// TC-495 (noel-nang-cao TQ-5): tải trước biến thể Hero còn lại, chỉ site_fx + trang chủ, sau load + lúc rảnh
describe("SeasonEffects data-season-warm (TC-495)", () => {
  let readyState: DocumentReadyState = "complete";
  const warm = () => html.hasAttribute("data-season-warm");

  beforeEach(() => {
    vi.useFakeTimers();
    readyState = "complete";
    vi.spyOn(document, "readyState", "get").mockImplementation(() => readyState);
    html.removeAttribute("data-season-warm");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    html.removeAttribute("data-season-warm");
  });

  it("gắn sau lúc rảnh khi site_fx + '/' (đã load)", () => {
    setHtml({ scope: "site_fx" });
    render(<SeasonEffects />);
    expect(warm()).toBe(false);
    act(() => void vi.runAllTimers());
    expect(warm()).toBe(true);
  });

  it("chưa load xong thì chờ sự kiện load rồi mới đến lúc rảnh", () => {
    readyState = "loading";
    setHtml({ scope: "site_fx" });
    render(<SeasonEffects />);
    act(() => void vi.runAllTimers());
    expect(warm()).toBe(false);
    readyState = "complete";
    act(() => {
      window.dispatchEvent(new Event("load"));
      vi.runAllTimers();
    });
    expect(warm()).toBe(true);
  });

  it("không gắn ở site, toggle, ngoài mùa, /venues, /admin", () => {
    const cases: [{ scope?: string }, string][] = [
      [{ scope: "site" }, "/"],
      [{ scope: "toggle" }, "/"],
      [{}, "/"],
      [{ scope: "site_fx" }, "/venues"],
      [{ scope: "site_fx" }, "/admin"],
    ];
    for (const [attrs, path] of cases) {
      state.pathname = path;
      setHtml(attrs);
      const { unmount } = render(<SeasonEffects />);
      act(() => void vi.runAllTimers());
      expect(warm(), `${attrs.scope} ${path}`).toBe(false);
      unmount();
    }
  });

  it("gỡ khi rời trang chủ và khi unmount", () => {
    setHtml({ scope: "site_fx" });
    const { rerender, unmount } = render(<SeasonEffects />);
    act(() => void vi.runAllTimers());
    expect(warm()).toBe(true);
    state.pathname = "/venues";
    rerender(<SeasonEffects />);
    expect(warm()).toBe(false);
    state.pathname = "/";
    rerender(<SeasonEffects />);
    act(() => void vi.runAllTimers());
    expect(warm()).toBe(true);
    unmount();
    expect(warm()).toBe(false);
  });
});
