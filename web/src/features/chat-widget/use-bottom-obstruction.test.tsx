// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOTTOM_BAR_VAR, useBottomObstruction } from "./use-bottom-obstruction";

// chat-widget TC-009 (hook dùng trong MobileConfirmBar)

let callback: ResizeObserverCallback = () => {};
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: ResizeObserverCallback) {
        callback = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty(BOTTOM_BAR_VAR);
});

function Bar() {
  const ref = useRef<HTMLDivElement>(null);
  useBottomObstruction(ref);
  return <div ref={ref} />;
}
const resize = (height: number) =>
  act(() =>
    callback(
      [
        {
          borderBoxSize: [{ blockSize: height }],
          contentRect: { height },
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    ),
  );
const value = () => document.documentElement.style.getPropertyValue(BOTTOM_BAR_VAR);

describe("useBottomObstruction", () => {
  it("đặt chiều cao thanh lên <html>, cập nhật khi đổi, xoá khi gỡ", () => {
    const { unmount } = render(<Bar />);
    resize(100);
    expect(value()).toBe("100px");
    resize(160);
    expect(value()).toBe("160px");
    resize(0);
    expect(value()).toBe("");
    resize(120);
    unmount();
    expect(value()).toBe("");
  });
});
