"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { next, type MascotEvent } from "./mascot-machine";
import type { MascotLive, MascotState } from "./types";

/**
 * Máy trạng thái linh vật + hẹn giờ + dữ liệu thời gian thực (`liveRef`: miệng khi nói, hướng nhìn).
 * `send` ổn định (không đổi giữa các lần render). Hẹn giờ bị huỷ khi gỡ component (đóng khung).
 */
export function useMascot() {
  const [state, setState] = useState<MascotState>("idle");
  const liveRef = useRef<MascotLive>({ talk: 0, gaze: null });
  const stateRef = useRef<MascotState>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback(function dispatch(event: MascotEvent) {
    const step = next(stateRef.current, event);
    if (!step.changed) return;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    stateRef.current = step.state;
    setState(step.state);
    if (step.holdMs !== null) {
      const from = step.state;
      timerRef.current = setTimeout(() => dispatch({ type: "TIMEOUT", from }), step.holdMs);
    }
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = null;
    },
    [],
  );

  return { state, liveRef, send };
}

/** Mắt nhìn theo chuột: chỉ khi có chuột thật; vector / 400px, chặn trong bán kính 1 (design 4.5). */
export const GAZE_RADIUS_PX = 400;
const POINTER_QUERY = "(hover: hover) and (pointer: fine)";

export function useGaze(
  targetRef: RefObject<HTMLElement | null>,
  liveRef: RefObject<MascotLive>,
  enabled: boolean,
): void {
  useEffect(() => {
    const live = liveRef.current;
    live.gaze = null;
    if (!enabled) return;
    if (typeof window.matchMedia !== "function" || !window.matchMedia(POINTER_QUERY).matches)
      return;

    let frame = 0;
    let x = 0;
    let y = 0;
    const update = () => {
      frame = 0;
      const el = targetRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = (x - (rect.left + rect.width / 2)) / GAZE_RADIUS_PX;
      const dy = (y - (rect.top + rect.height / 2)) / GAZE_RADIUS_PX;
      const length = Math.hypot(dx, dy);
      const scale = length > 1 ? 1 / length : 1;
      live.gaze = { x: dx * scale, y: dy * scale };
    };
    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame !== 0) cancelAnimationFrame(frame);
      live.gaze = null;
    };
  }, [targetRef, liveRef, enabled]);
}
