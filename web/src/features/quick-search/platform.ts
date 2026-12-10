"use client";

import { useSyncExternalStore } from "react";

// Nhãn phím bổ trợ theo hệ điều hành: "⌘" trên máy Mac / iPad, "Ctrl" còn lại. Bản server và lần render
// đầu luôn là "Ctrl" (tránh lệch hydrate), sau đó cập nhật theo trình duyệt.

const subscribe = () => () => {};
const isMac = () => /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

export function useModifierLabel(): "Ctrl" | "⌘" {
  return useSyncExternalStore(
    subscribe,
    () => (isMac() ? "⌘" : "Ctrl"),
    () => "Ctrl",
  );
}
