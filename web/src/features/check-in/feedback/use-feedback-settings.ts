"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { FEEDBACK_STORAGE_KEY, parseFeedback, type FeedbackSettings } from "./settings";

// Đọc / ghi cài đặt phản hồi bằng useSyncExternalStore: server snapshot = mặc định (không lệch hydrate),
// tab khác đổi thì đồng bộ qua sự kiện `storage`. Ghi localStorage lỗi (chế độ riêng tư, đầy) thì giữ
// giá trị trong bộ nhớ để công tắc vẫn dùng được trong phiên.

const listeners = new Set<() => void>();
/** Giá trị đã ghi trong phiên này (ưu tiên hơn localStorage khi ghi lỗi); undefined = chưa ghi. */
let memoryRaw: string | undefined;

function readRaw(): string | null {
  if (memoryRaw !== undefined) return memoryRaw;
  try {
    return localStorage.getItem(FEEDBACK_STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== FEEDBACK_STORAGE_KEY) return;
    memoryRaw = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    listeners.delete(listener);
  };
}

/** Ghi một phần cài đặt (dùng được ngoài React: test). */
export function writeFeedback(patch: Partial<FeedbackSettings>): void {
  const next = JSON.stringify({ ...parseFeedback(readRaw()), ...patch });
  memoryRaw = next;
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, next);
  } catch {
    // Không lưu được: vẫn dùng bản trong bộ nhớ
  }
  listeners.forEach((listener) => listener());
}

/** Chỉ để test: xoá bản trong bộ nhớ. */
export function resetFeedbackMemory(): void {
  memoryRaw = undefined;
}

export function useFeedbackSettings(): {
  settings: FeedbackSettings;
  setFeedback: (patch: Partial<FeedbackSettings>) => void;
} {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const settings = useMemo(() => parseFeedback(raw), [raw]);
  const setFeedback = useCallback((patch: Partial<FeedbackSettings>) => writeFeedback(patch), []);
  return { settings, setFeedback };
}
