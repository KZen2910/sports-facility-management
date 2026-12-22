// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStillCanvas } from "./still-canvas";

// Canvas nền tĩnh: vẽ khi có hộp, vẽ lại khi đổi DPR, và `dispose` ngắt mọi bộ theo dõi.
afterEach(() => vi.unstubAllGlobals());

describe("createStillCanvas", () => {
  it("dispose ngắt ResizeObserver và bộ theo dõi DPR; đổi DPR thì vẽ lại", () => {
    let roCb: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          roCb = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }));
    const draw = vi.fn();
    const ctx = { clearRect: vi.fn(), drawImage: draw };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    const img = new Image();
    const { canvas, dispose } = createStillCanvas(img, "left");
    roCb(); // chưa gắn vào trang: không vẽ, không giữ bộ theo dõi DPR
    expect(draw).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
    document.body.append(canvas);
    roCb();
    expect(draw).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(1);
    [...listeners][0](); // DPR đổi
    expect(draw).toHaveBeenCalledTimes(2);
    expect(listeners.size).toBe(1);
    dispose();
    expect(disconnect).toHaveBeenCalled();
    expect(listeners.size).toBe(0);
    roCb();
    expect(draw).toHaveBeenCalledTimes(2);
  });
});
