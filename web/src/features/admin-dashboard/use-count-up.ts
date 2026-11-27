"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Số đếm lên khi có dữ liệu / dữ liệu đổi (wave2 điểm 10): tối đa 600 ms, easeOutCubic, bắt đầu từ 0
// ở lần đầu và từ giá trị đang hiện ở các lần sau. Không chạy khi `prefers-reduced-motion: reduce`
// hoặc môi trường không có matchMedia (jsdom, server) → trả thẳng giá trị cuối.
// Giá trị cuối LUÔN là `target`: lần render đầu (kể cả render server) trả `target`, nên HTML server và
// client giống nhau; useLayoutEffect đặt về điểm xuất phát trước khi trình duyệt vẽ nên không nháy.

export const COUNT_UP_MS = 600;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useCountUp(target: number): number {
  const [value, setValue] = useState(target);
  const shown = useRef(target);
  const first = useRef(true);

  useIsoLayoutEffect(() => {
    const from = first.current ? 0 : shown.current;
    first.current = false;
    if (prefersReducedMotion() || !Number.isFinite(target) || from === target) {
      shown.current = target;
      setValue(target);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / COUNT_UP_MS);
      const next = progress >= 1 ? target : from + (target - from) * easeOutCubic(progress);
      shown.current = next;
      setValue(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    shown.current = from;
    setValue(from);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return value;
}
