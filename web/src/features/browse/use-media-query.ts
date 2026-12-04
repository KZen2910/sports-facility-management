"use client";

import { useSyncExternalStore } from "react";

/** Khớp `lg` của Tailwind: từ đây lưới giờ là bảng sân × giờ thay vì lưới 4 cột của một sân. */
export const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * Media query ở trình duyệt. Server và môi trường không có `matchMedia` luôn trả false (bố cục điện thoại,
 * thiết kế ưu tiên mobile). Chỉ dùng cho phần chỉ vẽ sau khi có dữ liệu từ API (không có trong HTML server),
 * nên không lệch hydration.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== "function") return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  );
}
