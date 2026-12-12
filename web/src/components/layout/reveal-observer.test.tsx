// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RevealObserver } from "./reveal-observer";

type Callback = (entries: IntersectionObserverEntry[]) => void;

let observers: FakeIO[] = [];
class FakeIO {
  observed = new Set<Element>();
  unobserved: Element[] = [];
  constructor(
    public callback: Callback,
    public options?: IntersectionObserverInit,
  ) {
    observers.push(this);
  }
  observe(el: Element) {
    this.observed.add(el);
  }
  unobserve(el: Element) {
    this.observed.delete(el);
    this.unobserved.push(el);
  }
  disconnect() {
    this.observed.clear();
  }
  fire(...els: Element[]) {
    this.callback(
      els.map(
        (target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry,
      ),
    );
  }
}

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** Giả vị trí của khối: top theo viewport 800px */
function block(top: number, label: string): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("data-reveal", "");
  el.textContent = label;
  el.getBoundingClientRect = () => ({ top }) as DOMRect;
  return el;
}

function page(...blocks: HTMLElement[]) {
  const main = document.createElement("main");
  blocks.forEach((b) => main.appendChild(b));
  document.body.appendChild(main);
  return main;
}

beforeEach(() => {
  observers = [];
  vi.stubGlobal("IntersectionObserver", FakeIO);
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  setReducedMotion(false);
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const state = (el: Element) => el.getAttribute("data-reveal-state");

describe("RevealObserver (TC-652, TC-656, TC-659)", () => {
  it("khối dưới màn hình → pending; khối đang thấy → done (không nháy)", () => {
    const visible = block(100, "a");
    const below = block(1200, "b");
    page(visible, below);
    render(<RevealObserver />);
    expect(state(visible)).toBe("done");
    expect(state(below)).toBe("pending");
    expect(observers[0]?.options?.threshold).toBe(0.15);
    expect(observers[0]?.observed.has(below)).toBe(true);
    expect(observers[0]?.observed.has(visible)).toBe(false);
  });

  it("vào khung → shown rồi done sau transitionend; chỉ một lần (unobserve)", () => {
    const below = block(1200, "b");
    page(below);
    render(<RevealObserver />);
    act(() => observers[0]?.fire(below));
    expect(state(below)).toBe("shown");
    expect(observers[0]?.unobserved).toContain(below);
    fireEvent.transitionEnd(below);
    expect(state(below)).toBe("done");
    // lần vào thứ hai: không còn pending nên không đổi
    act(() => observers[0]?.fire(below));
    expect(state(below)).toBe("done");
  });

  it("nhiều khối vào cùng lô: trễ theo thứ tự DOM 0, 60, … tối đa 300ms (TC-651)", () => {
    const blocks = Array.from({ length: 8 }, (_, i) => block(1000 + i * 50, String(i)));
    page(...blocks);
    render(<RevealObserver />);
    // phát theo thứ tự đảo ngược để chắc chắn sắp theo DOM
    act(() => observers[0]?.fire(...[...blocks].reverse()));
    expect(blocks.map((b) => b.style.getPropertyValue("--reveal-delay"))).toEqual([
      "0ms",
      "60ms",
      "120ms",
      "180ms",
      "240ms",
      "300ms",
      "300ms",
      "300ms",
    ]);
  });

  it("focusin vào bên trong khối pending → hiện ngay (done)", () => {
    const below = block(1200, "b");
    const button = document.createElement("button");
    below.appendChild(button);
    page(below);
    render(<RevealObserver />);
    expect(state(below)).toBe("pending");
    fireEvent.focusIn(button);
    expect(state(below)).toBe("done");
    expect(observers[0]?.unobserved).toContain(below);
  });

  it("khối thêm vào sau (đổi bộ lọc / trang) cũng được quét", async () => {
    const main = page(block(100, "a"));
    render(<RevealObserver />);
    const added = block(1500, "new");
    main.appendChild(added);
    await vi.waitFor(() => expect(state(added)).toBe("pending"));
  });

  it("không có IntersectionObserver: không gắn gì", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const below = block(1200, "b");
    page(below);
    render(<RevealObserver />);
    expect(state(below)).toBeNull();
  });

  it("giảm chuyển động: không gắn gì, không tạo observer", () => {
    setReducedMotion(true);
    const below = block(1200, "b");
    page(below);
    render(<RevealObserver />);
    expect(state(below)).toBeNull();
    expect(observers.length).toBe(0);
  });

  it("unmount gỡ ẩn khối chưa hiện (không để mờ mãi khi effect chạy lại)", () => {
    const below = block(1200, "b");
    page(below);
    const { unmount } = render(<RevealObserver />);
    expect(state(below)).toBe("pending");
    unmount();
    expect(state(below)).toBeNull();
  });
});

describe("CSS hiện dần", () => {
  const css = readFileSync(join(__dirname, "reveal.css"), "utf8");
  it("chỉ opacity + translate, 400ms, chỉ khi không giảm chuyển động; không dùng transform", () => {
    expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(css).toContain("opacity: 0");
    expect(css).toContain("translate: 0 16px");
    expect(css).toContain("opacity 400ms ease-out");
    expect(css).toContain("translate 400ms ease-out");
    expect(css).toContain("var(--reveal-delay, 0ms)");
    expect(css).not.toMatch(/\btransform:/);
  });
});
