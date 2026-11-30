// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { useEffect, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RENDER_STORAGE_KEY } from "../config";
import { DESKTOP, REDUCED, stubMatchMedia } from "../chat-test-utils";
import type { MascotLive, MascotProps } from "./types";

// chat-widget TC-118, 119, 139..145: khung linh vật chọn 2.5D / 3D, dự phòng, gaze.

const hoisted = vi.hoisted(() => ({
  mode: { value: "3d" as "2d" | "3d" },
  load3D: vi.fn(),
  mounts: { count: 0, unmounts: 0, props: null as unknown },
}));

vi.mock("./render-mode", async () => {
  const actual = await vi.importActual<typeof import("./render-mode")>("./render-mode");
  return { ...actual, chooseRenderMode: () => hoisted.mode.value };
});

vi.mock("./active-skin", async () => {
  const React = await import("react");
  const Flat = () => React.createElement("div", { "data-testid": "flat" });
  return {
    ACTIVE_SKIN: {
      id: "t",
      displayName: "T",
      expressions: {},
      Badge: Flat,
      Flat,
      load3D: hoisted.load3D,
    },
  };
});

let MascotStage: typeof import("./mascot-stage").MascotStage;

const liveRef = (): { current: MascotLive } => ({ current: { talk: 0, gaze: null } });

function Fake3D(props: MascotProps) {
  useEffect(() => {
    hoisted.mounts.props = props;
  });
  return <div data-testid="three" />;
}

beforeEach(async () => {
  // lazy() nhớ kết quả (kể cả lỗi) cho cả vòng đời module: nạp lại module cho mỗi test
  vi.resetModules();
  ({ MascotStage } = await import("./mascot-stage"));
  hoisted.mode.value = "3d";
  hoisted.load3D.mockReset();
  hoisted.load3D.mockImplementation(async () => ({
    default: Fake3D as ComponentType<MascotProps>,
  }));
  sessionStorage.clear();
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
  it("TC-144: chọn 2d thì giữ 2.5D, không gọi load3D", async () => {
    hoisted.mode.value = "2d";
    const { container } = render(stage());
    expect(screen.getByTestId("flat")).toBeTruthy();
    await act(async () => {});
    expect(hoisted.load3D).not.toHaveBeenCalled();
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it("TC-139: load3D chưa xong thì vẫn hiện 2.5D", async () => {
    hoisted.load3D.mockReturnValue(new Promise(() => {}));
    render(stage());
    await act(async () => {});
    expect(hoisted.load3D).toHaveBeenCalled();
    expect(screen.getByTestId("flat")).toBeTruthy();
    expect(screen.queryByTestId("three")).toBeNull();
  });

  it("TC-140: load3D reject thì vẫn 2.5D, không lỗi, nhớ 2d", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    hoisted.load3D.mockRejectedValue(new Error("network"));
    render(stage());
    await waitFor(() => expect(sessionStorage.getItem(RENDER_STORAGE_KEY)).toBe("2d"));
    expect(screen.getByTestId("flat")).toBeTruthy();
    expect(screen.queryByTestId("three")).toBeNull();
    errors.mockRestore();
  });

  it("TC-141: 3D gọi onReady thì hiện 3D, khung giữ nguyên kích thước", async () => {
    const { container } = render(stage());
    await waitFor(() => expect(screen.getByTestId("three")).toBeTruthy());
    const box = container.firstElementChild as HTMLElement;
    const before = box.className;
    act(() => (hoisted.mounts.props as MascotProps).onReady?.());
    expect(box.getAttribute("data-mode")).toBe("3d");
    expect(box.className).toBe(before);
    expect(box.className).toContain("size-28");
    expect(box.className).toContain("sm:size-24");
  });

  it.each(["slow", "context-lost", "load"] as const)(
    "TC-142: onFailure(%s) về 2.5D và ghi cờ 2d",
    async (reason) => {
      render(stage());
      await waitFor(() => expect(screen.getByTestId("three")).toBeTruthy());
      act(() => (hoisted.mounts.props as MascotProps).onFailure?.(reason));
      expect(screen.queryByTestId("three")).toBeNull();
      expect(screen.getByTestId("flat")).toBeTruthy();
      expect(sessionStorage.getItem(RENDER_STORAGE_KEY)).toBe("2d");
    },
  );

  it("TC-143: đổi sang reduced-motion khi đang ở 3D thì Canvas unmount", async () => {
    const view = render(stage(false));
    await waitFor(() => expect(screen.getByTestId("three")).toBeTruthy());
    view.rerender(stage(true));
    expect(screen.queryByTestId("three")).toBeNull();
    expect(screen.getByTestId("flat")).toBeTruthy();
  });

  it("rời 3D rồi bật lại: 2.5D hiện đủ trước, không để khoảng trống (reset ready / flatGone)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const view = render(stage(false));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    act(() => (hoisted.mounts.props as MascotProps).onReady?.());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.queryByTestId("flat")).toBeNull(); // 2.5D đã rút sau khi mờ chéo
    view.rerender(stage(true)); // reduced-motion bật: về 2.5D
    expect(screen.getByTestId("flat")).toBeTruthy();
    expect(screen.queryByTestId("three")).toBeNull();
    view.rerender(stage(false)); // tắt lại: 3D tải lại nhưng chưa vẽ
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId("flat")).toBeTruthy();
    const three = screen.getByTestId("three").parentElement as HTMLElement;
    expect(three.style.opacity).toBe("0");
    expect((screen.getByTestId("flat").parentElement as HTMLElement).style.opacity).toBe("1");
    vi.useRealTimers();
  });

  it("reduced-motion từ đầu: không gọi load3D", async () => {
    render(stage(true));
    await act(async () => {});
    expect(hoisted.load3D).not.toHaveBeenCalled();
  });

  it("TC-145: mở / đóng 10 lần, mỗi lần chỉ một Canvas và gỡ sạch", async () => {
    for (let i = 0; i < 10; i += 1) {
      const view = render(stage());
      await waitFor(() => expect(screen.getAllByTestId("three")).toHaveLength(1));
      view.unmount();
      expect(screen.queryAllByTestId("three")).toHaveLength(0);
    }
  });
});

describe("mắt nhìn theo chuột (TC-118, TC-119)", () => {
  const POINTER = "(hover: hover) and (pointer: fine)";
  let rafCallbacks: FrameRequestCallback[] = [];
  beforeEach(() => {
    hoisted.mode.value = "2d";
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
