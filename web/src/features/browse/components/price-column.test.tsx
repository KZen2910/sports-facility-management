// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceColumn } from "./price-column";

// ui-polish-2 FE-5 (TQ-5): tabIndex + tên chỉ gắn khi nội dung tràn; gỡ khi hết tràn.

let callbacks: Array<() => void> = [];
class FakeResizeObserver {
  constructor(cb: () => void) {
    callbacks.push(cb);
  }
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  callbacks = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setSize(el: HTMLElement, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
}

describe("PriceColumn", () => {
  it("không tràn → không tabIndex, không aria-labelledby", () => {
    const { container } = render(
      <PriceColumn labelledBy="price-title">
        <p>nội dung</p>
      </PriceColumn>,
    );
    const el = container.firstElementChild as HTMLElement;
    expect(el.hasAttribute("tabindex")).toBe(false);
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("tràn → gắn tabIndex=0 + role=group + aria-labelledby; hết tràn → gỡ", () => {
    const { container } = render(
      <PriceColumn labelledBy="price-title">
        <p>nội dung</p>
      </PriceColumn>,
    );
    const el = container.firstElementChild as HTMLElement;
    setSize(el, 900, 600);
    callbacks.forEach((cb) => cb());
    expect(el.getAttribute("tabindex")).toBe("0");
    expect(el.getAttribute("role")).toBe("group");
    expect(el.getAttribute("aria-labelledby")).toBe("price-title");
    setSize(el, 500, 500);
    callbacks.forEach((cb) => cb());
    expect(el.hasAttribute("tabindex")).toBe(false);
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("dính chỉ từ lg: có sticky + max-h theo khung nhìn", () => {
    const { container } = render(<PriceColumn labelledBy="x">a</PriceColumn>);
    const cls = (container.firstElementChild as HTMLElement).className;
    expect(cls).toContain("lg:sticky");
    expect(cls).toContain("lg:max-h-[calc(100dvh-3rem)]");
    expect(cls).toContain("lg:overflow-y-auto");
  });
});
