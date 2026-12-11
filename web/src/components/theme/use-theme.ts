"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  THEME_STORAGE_KEY,
  parseThemePreference,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

// Kho nhỏ cho lựa chọn giao diện, không thêm thư viện. Nguồn sự thật là localStorage (mọi thao tác
// try/catch); useSyncExternalStore giúp mọi bộ chọn trên trang (menu, footer) đổi cùng lúc và khớp
// với tab khác (sự kiện "storage") hoặc khi hệ điều hành đổi chế độ (matchMedia).

const CHANGE_EVENT = "sfc-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function readPreference(): ThemePreference {
  try {
    return parseThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

function applyTheme(preference: ThemePreference) {
  const resolved = resolveTheme(preference, systemPrefersDark());
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

/**
 * Gắn lại lớp `dark` / color-scheme theo lựa chọn đã lưu. Dùng sau khi React dựng lại cây gốc do lỗi
 * hydration (singleton <html> bị xoá thuộc tính do script <head> gắn).
 */
export function reapplyStoredTheme() {
  applyTheme(readPreference());
}

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  const onMedia = () => {
    applyTheme(readPreference());
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onMedia);
  media.addEventListener("change", onMedia);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onMedia);
    media.removeEventListener("change", onMedia);
  };
}

const serverPreference = (): ThemePreference => "system";
const serverResolved = (): ResolvedTheme => "light";

export function useThemePreference(): [ThemePreference, (next: ThemePreference) => void] {
  const preference = useSyncExternalStore(subscribe, readPreference, serverPreference);
  const setPreference = useCallback((next: ThemePreference) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Không lưu được (chế độ ẩn danh…): vẫn đổi giao diện cho phiên này.
    }
    applyTheme(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [preference, setPreference];
}

/** Giao diện đang áp dụng ("light" / "dark"), dùng cho thành phần cần biết như Sonner. */
export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.classList.contains("dark") ? "dark" : "light"),
    serverResolved,
  );
}
