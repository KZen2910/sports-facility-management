"use client";

import { useCallback, useRef, useState, type KeyboardEvent } from "react";

// Bố cục dùng chung của biểu đồ SVG tự vẽ (ADR-0033): SVG luôn vẽ theo pixel thật (1:1, không co theo
// viewBox) với CHIỀU CAO CỐ ĐỊNH; bề rộng = trục + n điểm × bề rộng cột. Khung rộng hơn thì cột dãn ra
// (tối đa MAX_POINT_WIDTH, phần còn lại để trống bên phải), khung hẹp hơn thì khung cuộn ngang. Nhờ vậy
// chữ trục luôn đủ đọc và mỗi điểm luôn ≥ 44px dù có 1 hay 100 điểm.

export const MIN_POINT_WIDTH = 44;
export const MAX_POINT_WIDTH = 120;

/** Bề rộng một cột: lấp đầy khung (trừ phần trục `left`), kẹp trong [MIN_POINT_WIDTH, MAX_POINT_WIDTH]. */
export function columnWidth(count: number, containerWidth: number, left: number): number {
  if (count <= 0 || containerWidth <= 0) return MIN_POINT_WIDTH;
  const fit = Math.floor((containerWidth - left) / count);
  return Math.min(MAX_POINT_WIDTH, Math.max(MIN_POINT_WIDTH, fit));
}

/** Theo dõi bề rộng một phần tử (ResizeObserver). Chưa đo / môi trường không có RO → 0. */
export function useElementWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined) setWidth(Math.round(next));
    });
    ro.observe(el);
    observer.current = ro;
  }, []);
  return [ref, width] as const;
}

/**
 * Roving tabindex cho các điểm của biểu đồ: cả biểu đồ chỉ một điểm dừng Tab; mũi tên / Home / End
 * chuyển giữa các điểm. Điểm đang focus (hoặc điểm đầu) là điểm duy nhất có tabIndex = 0.
 */
export function useRovingPoints(count: number) {
  const [current, setCurrent] = useState(0);
  const nodes = useRef<Array<SVGGElement | null>>([]);
  const tabbable = Math.min(current, Math.max(0, count - 1));

  const register = (index: number) => (el: SVGGElement | null) => {
    nodes.current[index] = el;
  };
  const tabIndexOf = (index: number) => (index === tabbable ? 0 : -1);
  const onKeyDown = (index: number) => (event: KeyboardEvent<SVGGElement>) => {
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = Math.min(count - 1, index + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;
    event.preventDefault();
    nodes.current[next]?.focus();
  };
  return { register, tabIndexOf, onKeyDown, markFocused: setCurrent };
}
