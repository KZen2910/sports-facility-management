"use client";

import { useCallback, useState } from "react";

// Khối đã từng vào khung nhìn (kèm `rootMargin` để mở sớm một chút). Một lần là đủ: không tắt khi cuộn
// đi. Không có IntersectionObserver thì coi như đã thấy.
export function useInViewOnce<T extends Element>(rootMargin = "300px") {
  const [seen, setSeen] = useState(false);
  const ref = useCallback(
    (node: T | null) => {
      if (node === null || seen) return;
      if (typeof IntersectionObserver === "undefined") {
        setSeen(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setSeen(true);
            observer.disconnect();
          }
        },
        { rootMargin },
      );
      observer.observe(node);
      return () => observer.disconnect();
    },
    [seen, rootMargin],
  );
  return { ref, seen };
}
