// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MASCOT_STATES, type MascotLive, type MascotState } from "../types";
import { OtterBadge } from "./otter-badge";
import { OtterFlat } from "./otter-flat";

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
    ],
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const live = (): { current: MascotLive } => ({ current: { talk: 0, gaze: null } });
const rootOf = (container: HTMLElement) => container.querySelector("svg") as SVGSVGElement;
const prop = (el: SVGSVGElement, name: string) => Number(el.style.getPropertyValue(name));

describe("OtterFlat / OtterBadge (chat-widget TC-117, TC-120, TC-121)", () => {
  it("TC-120: linh vật là trang trí: aria-hidden, không role / aria-label / title / alt / chữ", () => {
    for (const ui of [
      <OtterFlat key="f" state="idle" liveRef={live()} reducedMotion theme="light" />,
      <OtterBadge key="b" />,
    ]) {
      const { container, unmount } = render(ui);
      const svg = rootOf(container);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("role")).toBeNull();
      expect(svg.getAttribute("aria-label")).toBeNull();
      expect(svg.querySelector("title")).toBeNull();
      expect(svg.textContent).toBe("");
      unmount();
    }
  });

  it.each(["light", "dark"] as const)(
    "TC-121: 7 trạng thái không lỗi, đặt đúng tham số (%s)",
    (theme) => {
      for (const state of MASCOT_STATES) {
        const { container, unmount } = render(
          <OtterFlat state={state} liveRef={live()} reducedMotion theme={theme} />,
        );
        const svg = rootOf(container);
        expect(svg.getAttribute("data-state")).toBe(state);
        if (state === "sorry") {
          expect(prop(svg, "--ear-droop")).toBe(1);
          expect(prop(svg, "--sweat")).toBe(1);
        } else {
          expect(prop(svg, "--sweat")).toBe(0);
        }
        if (state === "wave") expect(prop(svg, "--arm-raise")).toBe(1);
        if (state === "point") expect(prop(svg, "--arm-point")).toBe(1);
        if (state === "thinking") expect(prop(svg, "--chin")).toBe(1);
        unmount();
      }
    },
  );

  it("dark có viền sáng (drop-shadow), light không", () => {
    const dark = render(<OtterFlat state="idle" liveRef={live()} reducedMotion theme="dark" />);
    expect(rootOf(dark.container).style.filter).toContain("drop-shadow");
    cleanup();
    const light = render(<OtterFlat state="idle" liveRef={live()} reducedMotion theme="light" />);
    expect(rootOf(light.container).style.filter).toBe("");
  });

  it("miệng: path cập nhật theo trạng thái", () => {
    const { container } = render(
      <OtterFlat state="happy" liveRef={live()} reducedMotion theme="light" />,
    );
    const mouth = container.querySelector("path[fill-opacity]") as SVGPathElement;
    expect(mouth.getAttribute("d")).toMatch(/^M91 100 Q100 /);
    expect(Number(mouth.getAttribute("fill-opacity"))).toBeGreaterThan(0);
  });

  it("reduced-motion: gán một lần, không có vòng vẽ", () => {
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    const l = live();
    const { container, rerender } = render(
      <OtterFlat state="idle" liveRef={l} reducedMotion theme="light" />,
    );
    expect(raf).not.toHaveBeenCalled();
    rerender(<OtterFlat state="sorry" liveRef={l} reducedMotion theme="light" />);
    expect(prop(rootOf(container), "--ear-droop")).toBe(1);
    raf.mockRestore();
  });

  it("TC-117: rảnh hơn 8 giây thì tung bóng đúng một lần; reduced-motion thì không", async () => {
    const run = async (reducedMotion: boolean) => {
      const { container, unmount } = render(
        <OtterFlat
          state={"idle" as MascotState}
          liveRef={live()}
          reducedMotion={reducedMotion}
          theme="light"
        />,
      );
      let rises = 0;
      let prev = 0;
      for (let i = 0; i < 700; i += 1) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(16);
        });
        const toss = prop(rootOf(container), "--toss");
        if (toss > 0.5 && prev <= 0.5) rises += 1;
        prev = toss;
      }
      unmount();
      return rises;
    };
    expect(await run(false)).toBe(1);
    expect(await run(true)).toBe(0);
  });
});

describe("Rái Cá Noel (seasonal-themes TC-399, TC-471)", () => {
  const nodes = (c: HTMLElement, sel: string) => [...c.querySelectorAll(sel)];

  it.each(MASCOT_STATES)(
    "TC-471 tư thế %s: hộp quà trong nhóm --toss, bóng gắn part=off, mũ trong nhóm đầu",
    (state) => {
      const { container } = render(
        <OtterFlat state={state} liveRef={live()} reducedMotion theme="light" />,
      );
      const noel = nodes(container, 'g[data-season-part="noel"]');
      expect(noel.length).toBe(3); // hộp quà, mũ, khăn
      for (const g of noel) expect(g.getAttribute("aria-hidden")).toBe("true");
      const toss = noel.find((g) => g.parentElement?.getAttribute("style")?.includes("--toss"));
      expect(toss).toBeDefined();
      const ball = toss!.parentElement!.querySelector('g[data-season-part="off"]');
      expect(ball).not.toBeNull();
      const hat = noel.find((g) => g.parentElement?.getAttribute("style")?.includes("--head-tilt"));
      expect(hat).toBeDefined();
      // màu phẳng, không id gradient
      expect(container.innerHTML).not.toMatch(/linearGradient|radialGradient/);
      expect(prop(rootOf(container), "--toss")).toBeGreaterThanOrEqual(0);
    },
  );

  it("TC-399 OtterBadge: mũ + khăn + hộp quà tĩnh, giữ viewBox, không quả bóng", () => {
    const { container } = render(<OtterBadge />);
    expect(rootOf(container).getAttribute("viewBox")).toBe("0 0 100 100");
    const noel = nodes(container, 'g[data-season-part="noel"]');
    expect(noel).toHaveLength(1);
    expect(noel[0].getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector('[data-season-part="off"]')).toBeNull();
  });
});
