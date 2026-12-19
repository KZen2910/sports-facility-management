// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const attrs = vi.hoisted(() => ({ season: "tet", scope: "site" as string }));
const mountInline = vi.hoisted(() => vi.fn(() => vi.fn()));
vi.mock("./season-runtime", () => ({ useSeasonAttrs: () => attrs }));
vi.mock("./tet/mount", () => ({ mountInline }));

import { SeasonInline } from "./season-inline";

beforeEach(() => {
  mountInline.mockClear();
  vi.stubGlobal("requestIdleCallback", (cb: () => void) => {
    cb();
    return 1;
  });
  vi.stubGlobal("cancelIdleCallback", () => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TC-1647 SeasonInline", () => {
  it("luôn render div rỗng aria-hidden", () => {
    attrs.season = "noel";
    const { container } = render(<SeasonInline kind="hero" />);
    const div = container.firstElementChild as HTMLElement;
    expect(div.getAttribute("aria-hidden")).toBe("true");
    expect(div.getAttribute("data-season-inline")).toBe("hero");
    expect(div.childElementCount).toBe(0);
  });

  it.each([
    ["noel", "site"],
    ["tet", "toggle"],
    ["", "site"],
  ])("ngoài mùa Tết cả trang (%s, %s) không nạp chunk", async (season, scope) => {
    attrs.season = season;
    attrs.scope = scope;
    render(<SeasonInline kind="margin" />);
    await Promise.resolve();
    expect(mountInline).not.toHaveBeenCalled();
  });

  it.each(["site", "site_fx"])("Tết mức %s: nạp chunk và gỡ khi unmount", async (scope) => {
    attrs.season = "tet";
    attrs.scope = scope;
    const { unmount } = render(<SeasonInline kind="hero" />);
    await vi.waitFor(() => expect(mountInline).toHaveBeenCalledTimes(1));
    const cleanupFn = mountInline.mock.results[0].value as ReturnType<typeof vi.fn>;
    unmount();
    expect(cleanupFn).toHaveBeenCalled();
  });
});
