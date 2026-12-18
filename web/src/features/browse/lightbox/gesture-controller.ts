import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_SCALE,
  IDENTITY,
  SNAP_TO_ONE,
  TAP_SLOP_PX,
  clampPan,
  isDoubleTap,
  pinch,
  resistDrag,
  stepDown,
  stepUp,
  swipeResult,
  zoomAt,
  type Bounds,
  type Point,
  type Size,
  type Tap,
  type Transform,
} from "./zoom-math";

// Cử chỉ của khung xem ảnh cụm sân (venue-lightbox design 4.4): vuốt chuyển ảnh, chạm đúp, chụm, kéo khi
// đã phóng, bấm nền để đóng. Tự viết bằng Pointer Events (ADR-0035), máy trạng thái dưới đây. Transform
// ghi thẳng vào style qua requestAnimationFrame, không setState mỗi pointermove; chỉ setState khi kết thúc
// cử chỉ (để cập nhật aria-disabled của nút + / −).

export type Measure = {
  stage: Size;
  /** Khung ảnh ở mức 1x (không tính transform của [data-zoom]). */
  frame: Size;
  /** Tâm khung ảnh theo toạ độ màn hình. */
  center: Point;
};

export type ZoomGestureOptions = {
  /** Phần tử gắn cử chỉ (nội dung dialog). null khi khung đóng. */
  root: HTMLElement | null;
  index: number;
  count: number;
  getZoomEl: () => HTMLElement | null;
  getTrackEl: () => HTMLElement | null;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  /** Hàm đo; mặc định đọc getBoundingClientRect (test thay được). */
  measure?: (root: HTMLElement) => Measure;
};

export type GestureController = {
  step: (dir: 1 | -1) => void;
  reset: () => void;
  dispose: () => void;
};

type Phase =
  "idle" | "pending" | "swipe" | "pan" | "pinch" | "panAfterPinch" | "waitLift" | "ignore";

/** Vị trí nghỉ của track: slide `index` nằm giữa; `dx` là độ lệch theo ngón (px). */
export const trackTransform = (index: number, dx = 0): string =>
  `translate3d(calc(${-index * 100}% + ${dx}px), 0, 0)`;

export function defaultMeasure(root: HTMLElement): Measure {
  const stage = root.querySelector("[data-stage]")?.getBoundingClientRect();
  const frame = root.querySelector('[data-active="true"] [data-frame]')?.getBoundingClientRect();
  return {
    stage: { w: stage?.width ?? 0, h: stage?.height ?? 0 },
    frame: { w: frame?.width ?? 0, h: frame?.height ?? 0 },
    center: {
      x: frame ? frame.left + frame.width / 2 : 0,
      y: frame ? frame.top + frame.height / 2 : 0,
    },
  };
}

const writeZoom = (el: HTMLElement, t: Transform) => {
  el.style.transform =
    t.s === 1 && t.x === 0 && t.y === 0 ? "" : `translate3d(${t.x}px, ${t.y}px, 0) scale(${t.s})`;
};

/**
 * Máy trạng thái cử chỉ gắn vào `el` (không phụ thuộc React, để hook chỉ còn gắn / gỡ). `getOptions` đọc
 * tuỳ chọn mới nhất; `onScale` báo mức phóng khi kết thúc cử chỉ.
 */
export function createGestureController(
  el: HTMLElement,
  getOptions: () => ZoomGestureOptions,
  onScale: (scale: number) => void,
): GestureController {
  const pointers = new Map<number, Point>();
  let phase: Phase = "idle";
  let tr: Transform = IDENTITY;
  let startT: Transform = IDENTITY;
  let startPt: Point = { x: 0, y: 0 };
  let startOnFrame = false;
  let swipeDx = 0;
  let meas: Measure | null = null;
  let pinchStart: { d: number; mid: Point; t0: Transform } | null = null;
  let lastTap: Tap | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let raf = 0;

  const doMeasure = () => (getOptions().measure ?? defaultMeasure)(el);
  const boundsOf = (m: Measure): Bounds => ({ frame: m.frame, stage: m.stage });
  const commitScale = () => onScale(tr.s);

  const clearWillChange = () => {
    const track = getOptions().getTrackEl();
    const zoom = getOptions().getZoomEl();
    if (track) track.style.willChange = "";
    if (zoom) zoom.style.willChange = "";
  };
  const renderNow = () => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (phase === "swipe") {
      const track = getOptions().getTrackEl();
      if (track) {
        track.style.transition = "none";
        track.style.willChange = "transform";
        track.style.transform = trackTransform(getOptions().index, swipeDx);
      }
    } else if (phase === "pan" || phase === "pinch" || phase === "panAfterPinch") {
      const zoom = getOptions().getZoomEl();
      if (zoom) {
        zoom.style.transition = "none";
        zoom.style.willChange = "transform";
        writeZoom(zoom, tr);
      }
    }
  };
  const requestRender = () => {
    if (!raf) raf = requestAnimationFrame(renderNow);
  };

  /** Đặt transform có hiệu ứng (lớp CSS motion-safe lo chuyển động; giảm chuyển động thì tức thì). */
  const setAnimated = (t: Transform) => {
    tr = t;
    const zoom = getOptions().getZoomEl();
    if (zoom) {
      zoom.style.transition = "";
      writeZoom(zoom, tr);
    }
    commitScale();
  };
  const restoreTrack = () => {
    const track = getOptions().getTrackEl();
    if (track) {
      track.style.transition = "";
      track.style.transform = trackTransform(getOptions().index);
    }
  };
  const clearClose = () => {
    if (closeTimer !== null) clearTimeout(closeTimer);
    closeTimer = null;
  };

  const handleTap = (x: number, y: number) => {
    const now: Tap = { t: Date.now(), x, y };
    const m = meas ?? doMeasure();
    if (isDoubleTap(lastTap, now)) {
      clearClose();
      lastTap = null;
      setAnimated(
        tr.s > 1
          ? IDENTITY
          : zoomAt(tr, DOUBLE_TAP_SCALE, { x: x - m.center.x, y: y - m.center.y }, boundsOf(m)),
      );
      return;
    }
    lastTap = now;
    // Tap đơn ngoài khung ảnh ở 1x → đóng, sau 300ms để chắc không phải chạm đúp (QB-1)
    if (!startOnFrame && tr.s === 1) {
      clearClose();
      closeTimer = setTimeout(() => {
        closeTimer = null;
        if (tr.s === 1) getOptions().onClose();
      }, DOUBLE_TAP_MS);
    }
  };

  const pinchSample = (m: Measure) => {
    const [a, b] = [...pointers.values()];
    return {
      d: Math.hypot(b.x - a.x, b.y - a.y),
      mid: { x: (a.x + b.x) / 2 - m.center.x, y: (a.y + b.y) / 2 - m.center.y },
    };
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest("button, a, [role=button]")) return;
    if (pointers.size >= 2) return; // pointer thứ 3 trở đi bị bỏ qua
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // bỏ qua: pointer đã hết hiệu lực
    }
    if (pointers.size === 1) {
      meas = doMeasure();
      phase = "pending";
      startPt = { x: e.clientX, y: e.clientY };
      startT = tr;
      swipeDx = 0;
      startOnFrame = !!target?.closest("[data-frame]");
    } else {
      if (phase === "swipe") {
        swipeDx = 0;
        restoreTrack();
      }
      meas = meas ?? doMeasure();
      lastTap = null;
      phase = "pinch";
      pinchStart = { ...pinchSample(meas), t0: tr };
    }
  };

  const onMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = meas ?? doMeasure();
    const dx = e.clientX - startPt.x;
    const dy = e.clientY - startPt.y;
    if (phase === "pending" && Math.hypot(dx, dy) > TAP_SLOP_PX) {
      if (tr.s > 1) phase = "pan";
      else if (Math.abs(dx) > Math.abs(dy)) phase = "swipe";
      else phase = "ignore"; // kéo dọc ở 1x: bỏ qua
      lastTap = null;
    }
    if (phase === "swipe") {
      const { index, count } = getOptions();
      swipeDx = resistDrag(dx, index, count);
      requestRender();
    } else if (phase === "pan" || phase === "panAfterPinch") {
      tr = clampPan({ x: startT.x + dx, y: startT.y + dy, s: tr.s }, boundsOf(m));
      requestRender();
    } else if (phase === "pinch" && pinchStart && pointers.size === 2) {
      tr = pinch(pinchStart.t0, pinchStart, pinchSample(m), boundsOf(m));
      requestRender();
    }
  };

  const onUp = (e: PointerEvent) =>
    finish(e.pointerId, e.clientX, e.clientY, e.type === "pointercancel");
  // Con trỏ mất quyền giữ mà không có pointerup (bị hệ thống lấy lại): coi như huỷ, gỡ id khỏi bảng
  const onLost = (e: PointerEvent) => {
    const pos = pointers.get(e.pointerId);
    if (pos) finish(e.pointerId, pos.x, pos.y, true);
  };
  const finish = (pointerId: number, clientX: number, clientY: number, cancelled: boolean) => {
    if (!pointers.has(pointerId)) return;
    pointers.delete(pointerId);
    try {
      el.releasePointerCapture(pointerId);
    } catch {
      // bỏ qua
    }
    const { index, count, onNext, onPrev } = getOptions();

    if (phase === "pending") {
      phase = "idle";
      if (!cancelled) handleTap(clientX, clientY);
    } else if (phase === "swipe") {
      const result = cancelled
        ? "stay"
        : swipeResult(clientX - startPt.x, clientY - startPt.y, index, count);
      phase = "idle";
      swipeDx = 0;
      renderNow();
      if (result === "next" || result === "prev") {
        // Để React ghi vị trí ảnh mới: track chạy từ chỗ đang kéo tới đó
        const track = getOptions().getTrackEl();
        if (track) track.style.transition = "";
        if (result === "next") onNext();
        else onPrev();
      } else {
        restoreTrack();
      }
    } else if (phase === "pan" || phase === "panAfterPinch") {
      phase = "idle";
      renderNow();
      const zoom = getOptions().getZoomEl();
      if (zoom) zoom.style.transition = "";
      commitScale();
    } else if (phase === "pinch") {
      const rest = [...pointers.values()][0];
      if (tr.s < SNAP_TO_ONE) {
        tr = IDENTITY;
        phase = "waitLift"; // KHÔNG swipe tới khi nhấc hết ngón
      } else {
        phase = "panAfterPinch";
        startT = tr;
        if (rest) startPt = rest;
      }
      pinchStart = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      const zoom = getOptions().getZoomEl();
      if (zoom) {
        zoom.style.transition = "";
        writeZoom(zoom, tr);
      }
      commitScale();
    }
    if (pointers.size === 0) {
      phase = "idle";
      clearWillChange();
    }
  };

  const onWheel = (e: WheelEvent) => {
    // Ctrl + lăn / pinch touchpad: chặn để TRANG không bị phóng (AC-03.4). Lăn thường không phóng (Q2).
    if (e.ctrlKey) e.preventDefault();
  };
  const preventDefault = (e: Event) => e.preventDefault();
  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length > 1) e.preventDefault(); // iOS Safari
  };
  const resetAll = () => {
    tr = IDENTITY;
    // Đang giữa cử chỉ (xoay màn hình): bỏ phần còn lại, không áp transform cũ
    if (pointers.size > 0) {
      if (phase === "swipe") {
        swipeDx = 0;
        restoreTrack();
      }
      phase = "ignore";
    }
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    for (const zoom of el.querySelectorAll<HTMLElement>("[data-zoom]")) {
      zoom.style.transition = "none";
      zoom.style.transform = "";
      void zoom.offsetWidth;
      zoom.style.transition = "";
    }
    commitScale();
  };

  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("wheel", onWheel, { passive: false });
  el.addEventListener("gesturestart", preventDefault);
  el.addEventListener("gesturechange", preventDefault);
  el.addEventListener("touchmove", onTouchMove, { passive: false });
  window.addEventListener("resize", resetAll);
  window.addEventListener("orientationchange", resetAll);

  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("lostpointercapture", onLost);
  el.addEventListener("wheel", onWheel, { passive: false });
  el.addEventListener("gesturestart", preventDefault);
  el.addEventListener("gesturechange", preventDefault);
  el.addEventListener("touchmove", onTouchMove, { passive: false });
  window.addEventListener("resize", resetAll);
  window.addEventListener("orientationchange", resetAll);

  return {
    step: (dir) => {
      const next = dir > 0 ? stepUp(tr.s) : stepDown(tr.s);
      setAnimated(zoomAt(tr, next, { x: 0, y: 0 }, boundsOf(doMeasure())));
    },
    reset: resetAll,
    dispose: () => {
      clearClose();
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("lostpointercapture", onLost);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", preventDefault);
      el.removeEventListener("gesturechange", preventDefault);
      el.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("resize", resetAll);
      window.removeEventListener("orientationchange", resetAll);
    },
  };
}
