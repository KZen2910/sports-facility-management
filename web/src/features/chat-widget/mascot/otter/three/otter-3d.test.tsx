// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RENDER_STORAGE_KEY } from "../../../config";
import { rememberTwoD } from "../../render-mode";
import type { MascotLive, MascotProps } from "../../types";

// Canvas / Watchdog của tầng 2 với @react-three/fiber giả: không cần WebGL.

const hoisted = vi.hoisted(() => ({
  canvas: null as EventTarget | null,
  frame: { current: null as null | (() => void) },
  canvasProps: { current: null as null | { frameloop?: string } },
}));

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  return {
    Canvas: (props: {
      children: ReactNode;
      frameloop?: string;
      onCreated?: (state: { gl: { domElement: EventTarget } }) => void;
    }) => {
      React.useEffect(() => {
        hoisted.canvasProps.current = props;
      });
      React.useEffect(() => {
        hoisted.canvas = new EventTarget();
        props.onCreated?.({ gl: { domElement: hoisted.canvas } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return React.createElement(React.Fragment, null, props.children);
    },
    useFrame: (cb: () => void) => {
      useEffect(() => {
        hoisted.frame.current = cb;
      });
    },
  };
});
vi.mock("./otter-model", () => ({ OtterModel: () => null }));

import Otter3D from "./otter-3d";

let now = 0;
let rafCallbacks: { id: number; cb: FrameRequestCallback }[] = [];
let rafId = 0;
const cancelRaf = vi.fn((id: number) => {
  rafCallbacks = rafCallbacks.filter((r) => r.id !== id);
});

beforeEach(() => {
  sessionStorage.clear();
  now = 0;
  rafCallbacks = [];
  rafId = 0;
  cancelRaf.mockClear();
  hoisted.frame.current = null;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    rafId += 1;
    rafCallbacks.push({ id: rafId, cb });
    return rafId;
  });
  vi.stubGlobal("cancelAnimationFrame", cancelRaf);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
});

const liveRef = (): { current: MascotLive } => ({ current: { talk: 0, gaze: null } });
const mount = (props: Partial<MascotProps> = {}) =>
  render(
    <Otter3D state="idle" liveRef={liveRef()} reducedMotion={false} theme="light" {...props} />,
  );
const frameAt = (t: number) => {
  now = t;
  act(() => hoisted.frame.current?.());
};
const flushRaf = () => act(() => rafCallbacks.splice(0).forEach((r) => r.cb(0)));

describe("Otter3D: webglcontextlost", () => {
  it("đang mở: mất context thì báo context-lost", () => {
    const onFailure = vi.fn();
    mount({ onFailure });
    hoisted.canvas?.dispatchEvent(new Event("webglcontextlost"));
    expect(onFailure).toHaveBeenCalledWith("context-lost");
  });

  it("gỡ component (đóng khung): context mất do R3F dọn dẹp KHÔNG phải lỗi, không ghi cờ 2d", () => {
    const onFailure = vi.fn(() => rememberTwoD());
    const view = mount({ onFailure });
    const canvas = hoisted.canvas;
    view.unmount();
    canvas?.dispatchEvent(new Event("webglcontextlost"));
    expect(onFailure).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(RENDER_STORAGE_KEY)).toBeNull();
  });
});

describe("Otter3D: Watchdog", () => {
  it("onReady chỉ gọi ở khung kế tiếp (qua requestAnimationFrame), một lần", () => {
    const onReady = vi.fn();
    mount({ onReady });
    frameAt(0);
    expect(onReady).not.toHaveBeenCalled();
    frameAt(16);
    flushRaf();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("gỡ component trước khung kế tiếp: huỷ rAF, không gọi onReady", () => {
    const onReady = vi.fn();
    const view = mount({ onReady });
    frameAt(0);
    view.unmount();
    expect(cancelRaf).toHaveBeenCalled();
    flushRaf();
    expect(onReady).not.toHaveBeenCalled();
  });

  it("dưới 30 khung / giây: báo slow đúng một lần", () => {
    const onFailure = vi.fn();
    mount({ onFailure });
    for (let t = 0; t <= 4000; t += 100) frameAt(t); // 10 khung / giây
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith("slow");
  });

  it("60 khung / giây: không báo", () => {
    const onFailure = vi.fn();
    mount({ onFailure });
    for (let t = 0; t <= 4000; t += 1000 / 60) frameAt(t);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("tab hiện lại thì đo lại từ đầu (không kết luận chậm vì tab bị ẩn)", () => {
    const onFailure = vi.fn();
    mount({ onFailure });
    for (let t = 0; t <= 2400; t += 100) frameAt(t); // chưa đủ 2 giây sau warm-up
    act(() => {
      document.dispatchEvent(new Event("visibilitychange")); // hidden = false: bắt đầu đo lại
    });
    for (let t = 2500; t <= 3400; t += 100) frameAt(t);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("tab ẩn: frameloop never; hiện lại: always", () => {
    mount();
    expect(hoisted.canvasProps.current?.frameloop).toBe("always");
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(hoisted.canvasProps.current?.frameloop).toBe("never");
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(hoisted.canvasProps.current?.frameloop).toBe("always");
  });
});
