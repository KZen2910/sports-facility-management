// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COUNT_UP_MS, useCountUp } from "./use-count-up";

// wave2 điểm 10: số đếm lên tối đa 600 ms, tắt khi giảm chuyển động, SSR luôn ra giá trị cuối.

function Probe({ value }: { value: number }) {
  const shown = useCountUp(value);
  return <p data-testid="v">{Math.round(shown)}</p>;
}

const mockMotion = (reduce: boolean) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
};

beforeEach(() =>
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }),
);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const text = () => screen.getByTestId("v").textContent;

describe("useCountUp", () => {
  it("render server luôn ra giá trị cuối (không lệch hydrate)", () => {
    mockMotion(false);
    expect(renderToString(<Probe value={750000} />)).toContain("750000");
  });

  it("chuyển động bình thường: đếm từ 0 lên giá trị cuối trong ≤ 600 ms", () => {
    mockMotion(false);
    render(<Probe value={1000} />);
    expect(Number(text())).toBeLessThan(1000);
    act(() => {
      vi.advanceTimersByTime(COUNT_UP_MS / 2);
    });
    const mid = Number(text());
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1000);
    act(() => {
      vi.advanceTimersByTime(COUNT_UP_MS);
    });
    expect(text()).toBe("1000");
  });

  it("giảm chuyển động: hiện thẳng giá trị cuối, không chạy khung hình nào", () => {
    mockMotion(true);
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    render(<Probe value={1000} />);
    expect(text()).toBe("1000");
    expect(raf).not.toHaveBeenCalled();
    raf.mockRestore();
  });

  it("dữ liệu đổi: đếm từ số đang hiện sang số mới (không về 0)", () => {
    mockMotion(false);
    const { rerender } = render(<Probe value={1000} />);
    for (let i = 0; i < 50; i += 1) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
    }
    expect(text()).toBe("1000");
    rerender(<Probe value={2000} />);
    expect(Number(text())).toBeGreaterThanOrEqual(1000);
    act(() => {
      vi.advanceTimersByTime(COUNT_UP_MS + 50);
    });
    expect(text()).toBe("2000");
  });
});
