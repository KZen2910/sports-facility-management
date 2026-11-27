"use client";

import { useSyncExternalStore } from "react";

// Mật độ bảng admin "Gọn / Thoáng" (design wave5 2.3): một lựa chọn dùng chung cho mọi bảng, lưu ở
// localStorage. Mọi đọc / ghi bọc try/catch (chế độ riêng tư, chặn lưu trữ): lỗi thì vẫn đổi được
// trong phiên (giữ ở biến module), chỉ không nhớ lần sau. Mặc định Thoáng.

export type Density = "comfortable" | "compact";

export const DENSITY_STORAGE_KEY = "admin-table-density";

let current: Density = "comfortable";
let loaded = false;
const listeners = new Set<() => void>();

function readStored(): Density {
  try {
    return window.localStorage.getItem(DENSITY_STORAGE_KEY) === "compact"
      ? "compact"
      : "comfortable";
  } catch {
    return "comfortable";
  }
}

const getSnapshot = (): Density => {
  if (!loaded) {
    loaded = true;
    current = readStored();
  }
  return current;
};
const getServerSnapshot = (): Density => "comfortable";

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setDensity(next: Density): void {
  loaded = true;
  current = next;
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, next);
  } catch {
    // Không lưu được: vẫn dùng cho phiên này
  }
  listeners.forEach((listener) => listener());
}

/** Chỉ cho test: quên giá trị đã đọc để lần sau đọc lại localStorage. */
export function resetDensityForTests(): void {
  loaded = false;
  current = "comfortable";
}

export function useTableDensity(): { density: Density; setDensity: (next: Density) => void } {
  const density = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { density, setDensity };
}
