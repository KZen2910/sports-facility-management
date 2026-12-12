// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

import { reset, start } from "@/lib/nav-progress";
import { NavProgress } from "./nav-progress";

beforeEach(() => {
  vi.useFakeTimers();
  reset();
  nav.pathname = "/";
  nav.search = "";
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  reset();
  vi.useRealTimers();
});

const bar = (c: HTMLElement) => c.querySelector(".nav-progress-bar") as HTMLElement;
const ball = (c: HTMLElement) => c.querySelector(".nav-progress-ball") as HTMLElement;
const status = (c: HTMLElement) => c.querySelector('[role="status"]') as HTMLElement;

describe("NavProgress (TC-638, TC-644)", () => {
  it("thanh và bóng aria-hidden, không nhận focus; vùng status rỗng khi idle", () => {
    const { container } = render(<NavProgress />);
    expect(bar(container).getAttribute("aria-hidden")).toBe("true");
    expect(ball(container).getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("[tabindex], a, button").length).toBe(0);
    expect(status(container).textContent).toBe("");
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
  });

  it("dưới 300ms không hiện; từ 300ms hiện kèm 'Đang tải trang'; xong thì mờ rồi ẩn", () => {
    const { container } = render(<NavProgress />);
    act(() => start("/venues"));
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(bar(container).getAttribute("data-phase")).toBe("pending");
    expect(status(container).textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(bar(container).getAttribute("data-phase")).toBe("visible");
    expect(ball(container).getAttribute("data-phase")).toBe("visible");
    expect(status(container).textContent).toBe("Đang tải trang");

    // pathname đổi → done()
    nav.pathname = "/venues";
    act(() => {
      cleanup();
    });
  });

  it("pathname đổi khi đang visible: fading rồi idle; chữ trạng thái bị xoá", () => {
    const { container, rerender } = render(<NavProgress />);
    act(() => start("/venues"));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(status(container).textContent).toBe("Đang tải trang");
    nav.pathname = "/venues";
    rerender(<NavProgress />);
    expect(bar(container).getAttribute("data-phase")).toBe("fading");
    expect(status(container).textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
  });

  it("chữ trạng thái chỉ có trong lúc visible: một lần cho mỗi lượt, xoá khi ẩn", () => {
    const { container } = render(<NavProgress />);
    const sample: string[] = [];
    const take = () => sample.push(status(container).textContent ?? "");
    act(() => start("/a"));
    take(); // pending
    act(() => {
      vi.advanceTimersByTime(300);
    });
    take(); // visible
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    take(); // vẫn visible, cùng chữ (không thêm lần đọc mới)
    act(() => {
      vi.advanceTimersByTime(20000); // quá hạn 15 giây → ẩn
    });
    take();
    expect(sample).toEqual(["", "Đang tải trang", "Đang tải trang", ""]);
  });

  it("đổi query (search) cũng kết thúc thanh", () => {
    const { container, rerender } = render(<NavProgress />);
    act(() => start("/?page=2"));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    nav.search = "page=2";
    rerender(<NavProgress />);
    expect(bar(container).getAttribute("data-phase")).toBe("fading");
  });
});

describe("CSS thanh tải (TC-650, BR-01)", () => {
  const css = readFileSync(join(__dirname, "nav-progress.css"), "utf8");

  it("thanh 3px cố định, màu chủ đạo, z-index 60, chạy dần tới 90% bằng một transition 8s", () => {
    expect(css).toMatch(/height: 3px/);
    expect(css).toContain("position: fixed");
    expect(css).toContain("background: var(--primary)");
    expect(css).toContain("z-index: 60");
    expect(css).toContain("scaleX(0.9)");
    expect(css).toContain("transform 8s cubic-bezier(0.1, 0.6, 0.2, 1)");
  });

  it("giảm chuyển động: thanh tĩnh scaleX(1) không transition, bóng không quay", () => {
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toContain("scaleX(1)");
    expect(reduced).toContain("transition: none");
    expect(reduced).toContain("animation: none");
  });

  it("bóng nằm dưới header 56px và dây đèn Noel, quay 0,8 giây", () => {
    expect(css).toContain("top: calc(3.5rem + 1.25rem)");
    expect(css).toContain("nav-progress-spin 0.8s linear infinite");
    expect(css).toContain("pointer-events: none");
  });
});
