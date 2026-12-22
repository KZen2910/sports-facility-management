// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DESKTOP, REDUCED, stubMatchMedia } from "../chat-test-utils";
import type { MascotLive } from "./types";

// chat-widget TC-118, 119: khung linh vật (chỉ 2.5D), gaze.

vi.mock("./active-skin", async () => {
  const React = await import("react");
  const Flat = () => React.createElement("div", { "data-testid": "flat" });
  return {
    ACTIVE_SKIN: { id: "t", displayName: "T", expressions: {}, Badge: Flat, Flat },
  };
});

let MascotStage: typeof import("./mascot-stage").MascotStage;

const liveRef = (): { current: MascotLive } => ({ current: { talk: 0, gaze: null } });

beforeEach(async () => {
  vi.resetModules();
  ({ MascotStage } = await import("./mascot-stage"));
  stubMatchMedia({ [DESKTOP]: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const stage = (reducedMotion = false) => (
  <MascotStage state="idle" liveRef={liveRef()} reducedMotion={reducedMotion} theme="light" />
);

describe("MascotStage", () => {
  it("chỉ hiện bản 2.5D, trang trí (aria-hidden), khung giữ kích thước cố định", () => {
    const { container } = render(stage());
    expect(screen.getByTestId("flat")).toBeTruthy();
    const box = container.firstElementChild as HTMLElement;
    expect(box.getAttribute("aria-hidden")).toBe("true");
    expect(box.className).toContain("size-28");
    expect(box.className).toContain("sm:size-24");
  });

  it("reduced-motion vẫn hiện 2.5D", () => {
    render(stage(true));
    expect(screen.getByTestId("flat")).toBeTruthy();
  });
});

describe("mắt nhìn theo chuột (TC-118, TC-119)", () => {
  const POINTER = "(hover: hover) and (pointer: fine)";
  let rafCallbacks: FrameRequestCallback[] = [];
  beforeEach(() => {
    rafCallbacks = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => rafCallbacks.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });
  const flush = () => act(() => rafCallbacks.splice(0).forEach((cb) => cb(0)));

  it("TC-118: gaze tỷ lệ vector / 400px, chặn bán kính 1, gỡ listener khi đóng", () => {
    stubMatchMedia({ [POINTER]: true });
    const remove = vi.spyOn(window, "removeEventListener");
    const ref = liveRef();
    const view = render(<MascotStage state="idle" liveRef={ref} reducedMotion theme="light" />);
    // jsdom: getBoundingClientRect = 0 nên tâm ở (0, 0)
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 200, clientY: -100 }));
    flush();
    expect(ref.current.gaze?.x).toBeCloseTo(0.5);
    expect(ref.current.gaze?.y).toBeCloseTo(-0.25);
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 4000, clientY: 0 }));
    flush();
    expect(ref.current.gaze?.x).toBeCloseTo(1);
    expect(Math.hypot(ref.current.gaze?.x ?? 0, ref.current.gaze?.y ?? 0)).toBeLessThanOrEqual(
      1.0001,
    );
    view.unmount();
    expect(remove).toHaveBeenCalledWith("pointermove", expect.any(Function));
    expect(ref.current.gaze).toBeNull();
  });

  it("TC-119: thiết bị cảm ứng: gaze null, không gắn pointermove", () => {
    stubMatchMedia({ [POINTER]: false, [REDUCED]: false });
    const add = vi.spyOn(window, "addEventListener");
    const ref = liveRef();
    render(<MascotStage state="idle" liveRef={ref} reducedMotion theme="light" />);
    expect(add.mock.calls.some(([type]) => type === "pointermove")).toBe(false);
    expect(ref.current.gaze).toBeNull();
  });
});
