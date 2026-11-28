"use client";

import { useEffect, type RefObject } from "react";

/** Biến CSS trên <html>: chiều cao thanh dính đáy của trang; nút nổi cộng vào vị trí để nằm trên thanh. */
export const BOTTOM_BAR_VAR = "--sfc-bottom-bar";

/**
 * Thanh dính đáy (ví dụ "Xác nhận đặt" trên /booking/new, điện thoại) báo chiều cao cho nút nổi
 * (AC-01.5). Chiều cao 0 (thanh bị ẩn bằng CSS ở màn lớn) hoặc gỡ component thì xoá biến.
 */
export function useBottomObstruction(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const apply = (height: number) => {
      if (height > 0) root.style.setProperty(BOTTOM_BAR_VAR, `${Math.ceil(height)}px`);
      else root.style.removeProperty(BOTTOM_BAR_VAR);
    };
    apply(el.getBoundingClientRect().height);
    if (typeof ResizeObserver !== "function") {
      return () => root.style.removeProperty(BOTTOM_BAR_VAR);
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      apply(entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty(BOTTOM_BAR_VAR);
    };
  }, [ref]);
}
