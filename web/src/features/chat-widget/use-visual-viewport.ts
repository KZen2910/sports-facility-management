"use client";

import { useEffect } from "react";

/**
 * Điện thoại: khi bàn phím ảo bật, visualViewport thu nhỏ còn layout viewport thì không. Ghi chiều cao
 * và độ lệch của visualViewport vào --chat-vh và --chat-top của khung để ô nhập luôn nằm trên bàn
 * phím (design chat-widget 4.7). Mặc định trong CSS là 100dvh và 0. Không đổi viewport toàn site
 * (interactiveWidget) vì sẽ ảnh hưởng thanh xác nhận đặt sân.
 */
export function useVisualViewport(element: HTMLElement | null, enabled: boolean): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!element || !enabled || !viewport) return;
    const update = () => {
      element.style.setProperty("--chat-vh", `${viewport.height}px`);
      element.style.setProperty("--chat-top", `${viewport.offsetTop}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      element.style.removeProperty("--chat-vh");
      element.style.removeProperty("--chat-top");
    };
  }, [element, enabled]);
}
