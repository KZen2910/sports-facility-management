// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { trackTransform, useZoomGestures, type Measure } from "./use-zoom-gestures";

// TC-1420..1423, 1435..1441, 1452, 1453 (venue-lightbox FE-6): máy trạng thái cử chỉ bằng Pointer Events.

const MEASURE: Measure = {
  stage: { w: 375, h: 600 },
  frame: { w: 375, h: 234 },
  center: { x: 187.5, y: 300 },
};

class FakePointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? "mouse";
    this.isPrimary = init.isPrimary ?? false;
  }
}

beforeAll(() => {
  // jsdom thiếu PointerEvent và các hàm giữ pointer
  Object.assign(window, { PointerEvent: FakePointerEvent });
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    hasPointerCapture: () => false,
  });
});

const handlers = { onNext: vi.fn(), onPrev: vi.fn(), onClose: vi.fn() };

function Harness({
  index = 1,
  count = 4,
  show = true,
}: {
  index?: number;
  count?: number;
  show?: boolean;
}) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const g = useZoomGestures({
    root,
    index,
    count,
    getZoomEl: () => root?.querySelector<HTMLElement>('[data-active="true"] [data-zoom]') ?? null,
    getTrackEl: () => root?.querySelector<HTMLElement>("[data-track]") ?? null,
    measure: () => MEASURE,
    ...handlers,
  });
  if (!show) return null;
  return (
    <div ref={setRoot} data-testid="root">
      <div data-testid="bg" style={{ width: 10, height: 10 }} />
      <div data-stage>
        <div data-track style={{ transform: trackTransform(index) }}>
          <div data-active="true">
            <div data-frame data-testid="frame">
              <div data-zoom data-testid="zoom" />
            </div>
          </div>
        </div>
      </div>
      <button type="button" data-testid="btn">
        nút
      </button>
      <button type="button" onClick={g.zoomIn}>
        in
      </button>
      <button type="button" onClick={g.zoomOut}>
        out
      </button>
      <button type="button" onClick={g.resetZoom}>
        reset
      </button>
      <output data-testid="scale">{g.scale}</output>
    </div>
  );
}

type Pt = { id: number; x: number; y: number; type?: string };
const init = (p: Pt) => ({
  pointerId: p.id,
  pointerType: p.type ?? "touch",
  clientX: p.x,
  clientY: p.y,
  isPrimary: p.id === 1,
  button: 0,
  bubbles: true,
  cancelable: true,
});
const down = (el: Element, p: Pt) => fireEvent.pointerDown(el, init(p));
const move = (el: Element, p: Pt) => fireEvent.pointerMove(el, init(p));
const up = (el: Element, p: Pt) => fireEvent.pointerUp(el, init(p));
const flush = () => act(() => void vi.advanceTimersByTime(20));
const zoomEl = () => screen.getByTestId("zoom");
const trackEl = () => document.querySelector("[data-track]") as HTMLElement;
const scaleOf = () => {
  const m = /scale\(([\d.]+)\)/.exec(zoomEl().style.transform);
  return m ? Number(m[1]) : 1;
};
const translateXOf = () => {
  const m = /translate3d\((-?[\d.]+)px/.exec(zoomEl().style.transform);
  return m ? Number(m[1]) : 0;
};

function swipe(el: Element, dx: number, dy = 0, type = "touch") {
  down(el, { id: 1, x: 200, y: 300, type });
  move(el, { id: 1, x: 200 + dx, y: 300 + dy, type });
  flush();
  up(el, { id: 1, x: 200 + dx, y: 300 + dy, type });
}

function doubleTap(el: Element, x = 250, y = 350, gap = 100, type = "touch") {
  down(el, { id: 1, x, y, type });
  up(el, { id: 1, x, y, type });
  act(() => void vi.advanceTimersByTime(gap));
  down(el, { id: 1, x, y, type });
  up(el, { id: 1, x, y, type });
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "Date", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  Object.values(handlers).forEach((fn) => fn.mockClear());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("vuốt chuyển ảnh ở 1x", () => {
  it("TC-1420/1421: 60px trái → onNext, 60px phải → onPrev; 40px và 49px không chuyển", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    swipe(root, -60);
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
    swipe(root, 60);
    expect(handlers.onPrev).toHaveBeenCalledTimes(1);
    swipe(root, -40);
    swipe(root, -49);
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
    expect(trackEl().style.transform).toBe(trackTransform(1));
  });

  it("TC-1420: chuột cũng chuyển ảnh (TQ-6)", () => {
    render(<Harness />);
    swipe(screen.getByTestId("root"), -80, 0, "mouse");
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
  });

  it("TC-1421: kéo chéo dọc trội bị bỏ qua", () => {
    render(<Harness />);
    swipe(screen.getByTestId("root"), -80, 120);
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it("track đi theo ngón khi kéo, rồi về chỗ nếu chưa đủ", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, { id: 1, x: 200, y: 300 });
    move(root, { id: 1, x: 150, y: 300 });
    flush();
    expect(trackEl().style.transform).toBe(trackTransform(1, -50));
    expect(trackEl().style.transition).toBe("none");
    up(root, { id: 1, x: 170, y: 300 });
    expect(trackEl().style.transform).toBe(trackTransform(1));
  });

  it("TC-1422: ở ảnh đầu kéo phải 120px / ảnh cuối kéo trái 120px: cản dx/3, không chuyển", () => {
    const { rerender } = render(<Harness index={0} />);
    const root = screen.getByTestId("root");
    down(root, { id: 1, x: 200, y: 300 });
    move(root, { id: 1, x: 320, y: 300 });
    flush();
    expect(trackEl().style.transform).toBe(trackTransform(0, 40));
    up(root, { id: 1, x: 320, y: 300 });
    expect(handlers.onPrev).not.toHaveBeenCalled();
    expect(trackEl().style.transform).toBe(trackTransform(0));

    rerender(<Harness index={3} />);
    swipe(root, -120);
    expect(handlers.onNext).not.toHaveBeenCalled();
  });

  it("TC-1423: pointercancel giữa lúc vuốt → về chỗ, không chuyển; pointer thứ 3 bị bỏ qua", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, { id: 1, x: 200, y: 300 });
    move(root, { id: 1, x: 100, y: 300 });
    flush();
    fireEvent.pointerCancel(root, init({ id: 1, x: 100, y: 300 }));
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(trackEl().style.transform).toBe(trackTransform(1));

    down(root, { id: 1, x: 100, y: 300 });
    down(root, { id: 2, x: 200, y: 300 });
    down(root, { id: 3, x: 300, y: 300 });
    move(root, { id: 3, x: 50, y: 50 });
    move(root, { id: 2, x: 300, y: 300 });
    flush();
    expect(scaleOf()).toBe(2);
    up(root, { id: 3, x: 50, y: 50 }); // pointer thừa không gây gì
    expect(scaleOf()).toBe(2);
  });

  it("nhấn vào nút không bắt đầu cử chỉ", () => {
    render(<Harness />);
    const btn = screen.getByTestId("btn");
    down(btn, { id: 1, x: 5, y: 5 });
    move(btn, { id: 1, x: -100, y: 5 });
    up(btn, { id: 1, x: -100, y: 5 });
    expect(handlers.onNext).not.toHaveBeenCalled();
  });
});

describe("chạm đúp", () => {
  it("TC-1435: chạm 2 lần (cảm ứng) → 2x tại điểm chạm; lần đúp nữa về 1x", () => {
    render(<Harness />);
    const frame = screen.getByTestId("frame");
    doubleTap(frame);
    expect(scaleOf()).toBe(2);
    // điểm chạm (250,350) lệch tâm (62.5, 50) → x = 62.5 − 2·62.5 = −62.5 (y bị kẹp vì ảnh thấp hơn vùng nhìn)
    expect(translateXOf()).toBe(-62.5);
    expect(screen.getByTestId("scale").textContent).toBe("2");
    doubleTap(frame);
    expect(zoomEl().style.transform).toBe("");
    expect(screen.getByTestId("scale").textContent).toBe("1");
  });

  it("TC-1435: bấm đúp bằng chuột cũng vậy", () => {
    render(<Harness />);
    doubleTap(screen.getByTestId("frame"), 250, 350, 100, "mouse");
    expect(scaleOf()).toBe(2);
  });

  it("TC-1436: cách 301ms hoặc 31px thì là hai chạm đơn; chạm đơn trên ảnh không làm gì", () => {
    render(<Harness />);
    const frame = screen.getByTestId("frame");
    doubleTap(frame, 250, 350, 301);
    expect(scaleOf()).toBe(1);
    // chạm kế tiếp cách chạm trước 31px
    act(() => void vi.advanceTimersByTime(1000));
    down(frame, { id: 1, x: 250, y: 350 });
    up(frame, { id: 1, x: 250, y: 350 });
    act(() => void vi.advanceTimersByTime(100));
    down(frame, { id: 1, x: 281, y: 350 });
    up(frame, { id: 1, x: 281, y: 350 });
    expect(scaleOf()).toBe(1);
    act(() => void vi.advanceTimersByTime(1000));
    expect(handlers.onClose).not.toHaveBeenCalled();
  });
});

describe("chụm hai ngón", () => {
  const A = (x = 100): Pt => ({ id: 1, x, y: 300 });
  const B = (x: number): Pt => ({ id: 2, x, y: 300 });

  it("TC-1437: ×2 → 2x; ×4 → kẹp 3x; thu lại → 1x", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, A());
    down(root, B(200));
    move(root, B(300)); // d 100 → 200
    flush();
    expect(scaleOf()).toBe(2);
    move(root, B(500)); // d = 400 so với d gốc 100 → ×4 → kẹp 3
    flush();
    expect(scaleOf()).toBe(3);
    move(root, B(110)); // d = 10 → thu
    flush();
    expect(zoomEl().style.transform).toBe("");
  });

  it("TC-1437: nhấc cả hai khi scale 1,03 → snap về 1x", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, A());
    down(root, B(200));
    move(root, B(203)); // ×1,03
    flush();
    up(root, B(203));
    up(root, A());
    expect(zoomEl().style.transform).toBe("");
    expect(screen.getByTestId("scale").textContent).toBe("1");
  });

  it("TC-1439a: chụm xong còn một ngón ở 1x → KHÔNG vuốt chuyển ảnh tới khi nhấc hết", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, A());
    down(root, B(200));
    move(root, B(190)); // không phóng
    flush();
    up(root, A());
    move(root, { id: 2, x: 90, y: 300 });
    flush();
    up(root, { id: 2, x: 90, y: 300 });
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(handlers.onPrev).not.toHaveBeenCalled();
    expect(trackEl().style.transform).toBe(trackTransform(1));
    // sau khi nhấc hết, vuốt lại bình thường
    swipe(root, -80);
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
  });

  it("TC-1439b: chụm tới 2x rồi còn một ngón kéo → pan, không chuyển ảnh", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, A());
    down(root, B(200));
    move(root, B(300));
    flush();
    const before = translateXOf();
    up(root, A());
    move(root, { id: 2, x: 250, y: 300 });
    flush();
    up(root, { id: 2, x: 250, y: 300 });
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(translateXOf()).toBeLessThan(before);
    expect(scaleOf()).toBe(2);
  });
});

describe("đang phóng", () => {
  it("TC-1438: ở 2x kéo 200px vượt mép → pan bị kẹp, không chuyển ảnh", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    doubleTap(screen.getByTestId("frame"), 187, 300); // 2x quanh tâm
    expect(scaleOf()).toBe(2);
    swipe(root, -200);
    expect(translateXOf()).toBe(-187.5);
    swipe(root, 600);
    expect(translateXOf()).toBe(187.5);
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(handlers.onPrev).not.toHaveBeenCalled();
  });
});

describe("bấm nền để đóng", () => {
  it("TC-1452: tap đơn vào nền ở 1x → onClose sau 300ms (299ms chưa)", () => {
    render(<Harness />);
    const bg = screen.getByTestId("bg");
    down(bg, { id: 1, x: 5, y: 5 });
    up(bg, { id: 1, x: 5, y: 5 });
    act(() => void vi.advanceTimersByTime(299));
    expect(handlers.onClose).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });

  it("TC-1453: tap trên ảnh không đóng; tap nền khi đang 2x không đóng; đúp ở nền huỷ lần đóng chờ", () => {
    render(<Harness />);
    const frame = screen.getByTestId("frame");
    const bg = screen.getByTestId("bg");
    down(frame, { id: 1, x: 190, y: 300 });
    up(frame, { id: 1, x: 190, y: 300 });
    act(() => void vi.advanceTimersByTime(1000));
    expect(handlers.onClose).not.toHaveBeenCalled();

    doubleTap(frame, 190, 300);
    expect(scaleOf()).toBe(2);
    down(bg, { id: 1, x: 5, y: 5 });
    up(bg, { id: 1, x: 5, y: 5 });
    act(() => void vi.advanceTimersByTime(1000));
    expect(handlers.onClose).not.toHaveBeenCalled();

    doubleTap(frame, 190, 300); // về 1x
    expect(scaleOf()).toBe(1);
    doubleTap(bg, 5, 5);
    act(() => void vi.advanceTimersByTime(1000));
    expect(handlers.onClose).not.toHaveBeenCalled();
  });
});

describe("nút / API", () => {
  it("zoomIn / zoomOut / resetZoom theo bậc quanh tâm, cập nhật scale", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("in"));
    expect(scaleOf()).toBe(2);
    fireEvent.click(screen.getByText("in"));
    fireEvent.click(screen.getByText("in"));
    expect(scaleOf()).toBe(3);
    expect(screen.getByTestId("scale").textContent).toBe("3");
    fireEvent.click(screen.getByText("out"));
    expect(scaleOf()).toBe(2);
    fireEvent.click(screen.getByText("reset"));
    expect(zoomEl().style.transform).toBe("");
    expect(screen.getByTestId("scale").textContent).toBe("1");
  });

  it("TC-1445c: resize về 1x", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("in"));
    expect(scaleOf()).toBe(2);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(zoomEl().style.transform).toBe("");
  });
});

describe("độ bền của cử chỉ", () => {
  it("đang kéo thì có will-change: transform, xong thì bỏ", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, { id: 1, x: 200, y: 300 });
    move(root, { id: 1, x: 150, y: 300 });
    flush();
    expect(trackEl().style.willChange).toBe("transform");
    up(root, { id: 1, x: 150, y: 300 });
    expect(trackEl().style.willChange).toBe("");
  });

  it("lostpointercapture khi đang vuốt: huỷ cử chỉ, không chuyển ảnh, id được gỡ", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    down(root, { id: 1, x: 200, y: 300 });
    move(root, { id: 1, x: 100, y: 300 });
    flush();
    fireEvent(root, new FakePointerEvent("lostpointercapture", { pointerId: 1, bubbles: true }));
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(trackEl().style.transform).toBe(trackTransform(1));
    // Id đã gỡ: ngón mới vuốt bình thường
    swipe(root, -80);
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
  });

  it("resize giữa cử chỉ: bỏ phần còn lại, không áp transform cũ", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    doubleTap(screen.getByTestId("frame"), 187, 300);
    expect(scaleOf()).toBe(2);
    down(root, { id: 1, x: 200, y: 300 });
    move(root, { id: 1, x: 100, y: 300 });
    act(() => void window.dispatchEvent(new Event("resize")));
    move(root, { id: 1, x: 50, y: 300 });
    flush();
    up(root, { id: 1, x: 50, y: 300 });
    expect(zoomEl().style.transform).toBe("");
    expect(handlers.onNext).not.toHaveBeenCalled();
  });
});

describe("chặn trang bị phóng / cuộn", () => {
  it("TC-1440: wheel thường không bị chặn; wheel có ctrlKey bị chặn", () => {
    render(<Harness />);
    const root = screen.getByTestId("root");
    expect(fireEvent.wheel(root, { deltaY: 100 })).toBe(true);
    expect(zoomEl().style.transform).toBe("");
    expect(fireEvent.wheel(root, { deltaY: -100, ctrlKey: true })).toBe(false);
  });

  it("TC-1441: gesturestart / gesturechange / touchmove 2 ngón bị chặn; đóng khung thì gỡ listener", () => {
    const removed: string[] = [];
    const spy = vi.spyOn(EventTarget.prototype, "removeEventListener").mockImplementation(function (
      this: EventTarget,
      type: string,
    ) {
      removed.push(type);
    });
    const { rerender } = render(<Harness />);
    const root = screen.getByTestId("root");
    for (const type of ["gesturestart", "gesturechange"]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      root.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    const two = new Event("touchmove", { bubbles: true, cancelable: true });
    Object.defineProperty(two, "touches", { value: [{}, {}] });
    root.dispatchEvent(two);
    expect(two.defaultPrevented).toBe(true);
    const one = new Event("touchmove", { bubbles: true, cancelable: true });
    Object.defineProperty(one, "touches", { value: [{}] });
    root.dispatchEvent(one);
    expect(one.defaultPrevented).toBe(false);

    rerender(<Harness show={false} />);
    expect(removed).toEqual(
      expect.arrayContaining([
        "gesturestart",
        "gesturechange",
        "touchmove",
        "wheel",
        "pointerdown",
      ]),
    );
    spy.mockRestore();
  });
});
