// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubLayout } from "../test-utils";
import { scrollToTarget } from "./scroll";

beforeEach(() => {
  stubLayout();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("scrollToTarget", () => {
  it("đặt scroll-margin (header dính + 16px; 40vh dưới đáy trên điện thoại) rồi cuộn 'nearest'", async () => {
    document.body.innerHTML = `<div id="t"></div>`;
    const el = document.getElementById("t")!;
    Object.defineProperty(window, "innerHeight", { value: 700, configurable: true });
    const restore = await scrollToTarget(
      el,
      { reducedMotion: true, mobile: true, headerHeight: 56 },
      new AbortController().signal,
    );
    expect(el.style.scrollMarginTop).toBe("72px");
    expect(el.style.scrollMarginBottom).toBe("280px");
    expect(el.scrollIntoView).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
    restore();
    expect(el.style.scrollMarginTop).toBe("");
  });

  it("máy tính chừa 16px đáy; bình thường cuộn mượt", async () => {
    document.body.innerHTML = `<div id="t"></div>`;
    const el = document.getElementById("t")!;
    await scrollToTarget(el, { reducedMotion: false, mobile: false }, new AbortController().signal);
    expect(el.style.scrollMarginBottom).toBe("16px");
    expect(el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
  });
});
