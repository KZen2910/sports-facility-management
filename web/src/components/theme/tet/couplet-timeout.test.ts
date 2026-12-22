// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// TC-1639 / B-7: câu đối được viết bằng animation CSS (như bản duyệt), KHÔNG phụ thuộc chunk GSAP: chunk không tới
// thì chữ vẫn được viết đúng lịch, xong thì gỡ data-write và gắn data-tet-fx-done="write".
vi.mock("./fx", () => new Promise(() => {}));
vi.mock("./inline-svg", () => ({
  loadSvg: async () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [t, d] of [
      [0.15, 0.3],
      [0.5, 0.4],
    ]) {
      const seg = document.createElementNS("http://www.w3.org/2000/svg", "path");
      seg.setAttribute("class", "seg");
      seg.setAttribute("style", `--t:${t}s;--d:${d}s`);
      svg.append(seg);
    }
    return svg;
  },
  preload: () => {},
}));

import { resetGateForTest } from "./gsap-gate";
import { mountCouplet } from "./mount";

let observers: Array<(entries: unknown[]) => void> = [];

function openGate() {
  const html = document.documentElement;
  html.setAttribute("data-season", "tet");
  html.setAttribute("data-season-scope", "site_fx");
  window.history.pushState({}, "", "/venues/san-a");
  window.matchMedia = ((query: string) => ({
    matches: query.includes("min-width"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetGateForTest();
  openGate();
  observers = [];
  class FakeObserver {
    constructor(cb: (entries: unknown[]) => void) {
      observers.push(cb);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-season");
  document.documentElement.removeAttribute("data-season-scope");
});

describe("B-7 viết câu đối bằng animation CSS", () => {
  it("chờ (wait) tới khi cuộn tới, rồi chạy (run) và xong đúng lịch, không cần GSAP", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const stop = mountCouplet(host, { left: "phuc-loc-day-nha", right: "an-khang-thinh-vuong" });
    await vi.advanceTimersByTimeAsync(10);
    const svgs = Array.from(host.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) expect(svg.getAttribute("data-write")).toBe("wait");
    for (const cb of observers) cb(svgs.map((target) => ({ isIntersecting: true, target })));
    for (const svg of svgs) expect(svg.getAttribute("data-write")).toBe("run");
    // nét cuối kết thúc ở 0,9 s; chốt sau 0,25 s nữa
    await vi.advanceTimersByTimeAsync(1100);
    for (const svg of svgs) expect(svg.getAttribute("data-write")).toBe("run");
    await vi.advanceTimersByTimeAsync(100);
    for (const svg of svgs) {
      expect(svg.hasAttribute("data-write")).toBe(false);
      expect(svg.getAttribute("data-tet-fx-done")).toBe("write");
    }
    stop();
  });

  it("không có IntersectionObserver: viết ngay, không kẹt ở chờ", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const host = document.createElement("div");
    document.body.append(host);
    const stop = mountCouplet(host, { left: "phuc-loc-day-nha", right: "an-khang-thinh-vuong" });
    await vi.advanceTimersByTimeAsync(10);
    const svgs = Array.from(host.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) expect(svg.getAttribute("data-write")).toBe("run");
    await vi.advanceTimersByTimeAsync(1300);
    for (const svg of svgs) expect(svg.getAttribute("data-tet-fx-done")).toBe("write");
    stop();
  });

  it("gỡ giữa lúc viết: dọn data-write, không gắn done", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const stop = mountCouplet(host, { left: "phuc-loc-day-nha", right: "an-khang-thinh-vuong" });
    await vi.advanceTimersByTimeAsync(10);
    const svgs = Array.from(host.querySelectorAll("svg"));
    for (const cb of observers) cb(svgs.map((target) => ({ isIntersecting: true, target })));
    stop();
    await vi.advanceTimersByTimeAsync(2000);
    for (const svg of svgs) expect(svg.hasAttribute("data-tet-fx-done")).toBe(false);
  });

  it("CSS: nét tuyến tính theo --t / --d, ẩn đầu nét chưa tới lượt (opacity 0), không GSAP", () => {
    const css = readFileSync(resolve(__dirname, "../season-inline.css"), "utf8");
    expect(css).toMatch(
      /\[data-write="run"\] \.seg\s*\{\s*animation:\s*tet-ve-net var\(--d\) linear var\(--t\) both/,
    );
    expect(css).toMatch(/\[data-write\] \.seg\s*\{[^}]*opacity:\s*0/);
  });
});
