// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// TC-1639: chunk GSAP không tới (không bao giờ resolve) thì chữ câu đối ẩn tối đa 1,5 s rồi hiện sẵn.
vi.mock("./fx", () => new Promise(() => {}));
vi.mock("./inline-svg", () => ({
  loadSvg: async () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    return svg;
  },
  preload: () => {},
}));

import { loadFxWithin, resetGateForTest } from "./gsap-gate";
import { mountCouplet } from "./mount";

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
});
afterEach(() => {
  vi.useRealTimers();
  document.documentElement.removeAttribute("data-season");
  document.documentElement.removeAttribute("data-season-scope");
});

describe("TC-1639 chờ GSAP tối đa 1,5 s", () => {
  it("loadFxWithin(1500) trả null đúng lúc 1500 ms khi chunk không tới", async () => {
    let result: unknown = "pending";
    void loadFxWithin(1500).then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(1499);
    expect(result).toBe("pending");
    await vi.advanceTimersByTimeAsync(2);
    expect(result).toBeNull();
  });

  it("mountCouplet: data-write=wait lúc đầu, gỡ sau 1,5 s, không ném lỗi", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const stop = mountCouplet(host, { left: "phuc-loc-day-nha", right: "an-khang-thinh-vuong" });
    await vi.advanceTimersByTimeAsync(10);
    const svgs = Array.from(host.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) expect(svg.getAttribute("data-write")).toBe("wait");
    await vi.advanceTimersByTimeAsync(1400);
    for (const svg of svgs) expect(svg.getAttribute("data-write")).toBe("wait");
    await vi.advanceTimersByTimeAsync(200);
    for (const svg of svgs) expect(svg.hasAttribute("data-write")).toBe(false);
    stop();
  });
});
