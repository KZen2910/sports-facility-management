// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFireworks, playHeroShow, playSuccessShow } from "./fireworks";

function makeCanvas() {
  const canvas = document.createElement("canvas");
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.spyOn(canvas, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  Object.defineProperty(canvas, "clientWidth", { value: 800 });
  Object.defineProperty(canvas, "clientHeight", { value: 500 });
  return canvas;
}

beforeEach(() => {
  vi.useFakeTimers();
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
    window.setTimeout(() => {
      now += 16;
      cb(now);
    }, 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("N8 pháo hoa canvas", () => {
  it("Hero Tối: đúng 6 quả rồi hết vòng vẽ", () => {
    const fw = createFireworks(makeCanvas());
    playHeroShow(fw, 800, 500);
    vi.advanceTimersByTime(30_000);
    expect(fw.burst).toBe(6);
    expect(vi.getTimerCount()).toBe(0); // không còn timer / rAF nào
    fw.destroy();
  });
  it("màn thành công: 4 quả", () => {
    const fw = createFireworks(makeCanvas());
    playSuccessShow(fw, 800, 500);
    vi.advanceTimersByTime(5_000);
    expect(fw.burst).toBe(4);
    fw.destroy();
  });
  it("quả lớn (size > 1) nổ nhiều hạt hơn quả thường; Hero (size mặc định) không đổi", () => {
    const arcs = (size?: number) => {
      const canvas = document.createElement("canvas");
      let n = 0;
      const ctx = new Proxy(
        {},
        {
          get: (_t, key) => (key === "arc" ? () => (n += 1) : () => undefined),
          set: () => true,
        },
      );
      vi.spyOn(canvas, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
      Object.defineProperty(canvas, "clientWidth", { value: 800 });
      Object.defineProperty(canvas, "clientHeight", { value: 500 });
      const fw = createFireworks(canvas);
      fw.launch(100, 100, "#fff", 0, size);
      vi.advanceTimersByTime(1000);
      fw.destroy();
      return n;
    };
    expect(arcs(1.9)).toBeGreaterThan(arcs());
  });
  it("stop() dừng ngay: quả chưa bắn bị huỷ", () => {
    const fw = createFireworks(makeCanvas());
    playHeroShow(fw, 800, 500);
    vi.advanceTimersByTime(300);
    fw.stop();
    vi.advanceTimersByTime(30_000);
    expect(fw.burst).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    fw.destroy();
  });
  it("tab ẩn thì dừng và không bắn bù", () => {
    const fw = createFireworks(makeCanvas());
    playHeroShow(fw, 800, 500);
    vi.advanceTimersByTime(300);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(30_000);
    expect(fw.burst).toBe(0);
    fw.destroy();
  });
});
