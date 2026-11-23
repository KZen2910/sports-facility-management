"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Khớp media query hay không (ví dụ "(min-width: 768px)"). Trên server và lần render hydrate đầu
 * tiên trả `false` (ưu tiên mobile); môi trường không có matchMedia (test jsdom) cũng trả `false`.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  );
}
