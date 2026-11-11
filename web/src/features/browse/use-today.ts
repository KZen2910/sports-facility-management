"use client";

import { useSyncExternalStore } from "react";
import { vnToday } from "./dates";

// "Hôm nay" theo giờ Việt Nam ở trình duyệt, tính lại khi tab được focus / hiện lại (trang cache qua
// nửa đêm vẫn đúng ngày – design venue-browse 4.2, 4.4). Chuỗi "yyyy-MM-dd" nên so sánh ổn định.

function subscribe(onChange: () => void) {
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

export function useToday(): string {
  return useSyncExternalStore(
    subscribe,
    () => vnToday(),
    () => vnToday(),
  );
}
