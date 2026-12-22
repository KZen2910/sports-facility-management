// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SeasonSnow from "./season-snow";

let mobile = false;
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("640") ? mobile : false,
    media: query,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const root = () => document.querySelector("[data-season-snow]") as HTMLElement;

describe("SeasonSnow", { timeout: 30_000 }, () => {
  it("TC-374 aria-hidden, pointer-events none, fixed, z-index 30, chỉ transform / opacity", () => {
    render(<SeasonSnow />);
    expect(root().getAttribute("aria-hidden")).toBe("true");
    expect(root().style.pointerEvents).toBe("none");
    expect(root().style.position).toBe("fixed");
    expect(root().style.zIndex).toBe("30");
    const flake = root().firstElementChild as HTMLElement;
    expect(flake.style.animation).toContain("season-snowfall");
    expect(flake.style.left).toMatch(/%$/);
    expect(flake.style.top).toBe("0px");
  });

  it("TC-369 50 bông ở màn hình rộng, 25 ở ≤ 640px", () => {
    mobile = false;
    const { unmount } = render(<SeasonSnow />);
    expect(root().children).toHaveLength(50);
    unmount();
    mobile = true;
    render(<SeasonSnow />);
    expect(root().children).toHaveLength(25);
    mobile = false;
  });

  it("TC-373 tab ẩn thì data-paused, hiện lại thì bỏ", () => {
    render(<SeasonSnow />);
    expect(root().hasAttribute("data-paused")).toBe(false);
    const hidden = vi.spyOn(document, "hidden", "get");
    hidden.mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(root().hasAttribute("data-paused")).toBe(true);
    expect((root().firstElementChild as HTMLElement).style.animationPlayState).toBe("paused");
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(root().hasAttribute("data-paused")).toBe(false);
    hidden.mockRestore();
  });

  it("TC-376 không có nút / khoá lưu trữ tắt tuyết riêng", () => {
    const scan = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) return scan(p);
        return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
      });
    for (const file of scan(join(__dirname, "..", ".."))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/sfc-snow-paused|Tuyết: Bật|Tuyết: Tắt/);
    }
  });
});

describe("SeasonSnow - cánh hoa Tết", () => {
  it("TC-1586 cánh hoa: 30 / 15 cánh, ở / chỉ 8 / 6, hình cánh và keyframe riêng", () => {
    mobile = false;
    const a = render(<SeasonSnow kind="petal" />);
    expect(root().children).toHaveLength(30);
    expect(root().getAttribute("data-fall")).toBe("petal");
    expect((root().firstElementChild as HTMLElement).style.animation).toContain("season-petalfall");
    a.unmount();
    const b = render(<SeasonSnow kind="petal" home />);
    expect(root().children).toHaveLength(8);
    b.unmount();
    mobile = true;
    const c = render(<SeasonSnow kind="petal" />);
    expect(root().children).toHaveLength(15);
    c.unmount();
    render(<SeasonSnow kind="petal" home />);
    expect(root().children).toHaveLength(6);
  });
});
