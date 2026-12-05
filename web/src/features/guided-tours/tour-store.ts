import { useSyncExternalStore } from "react";

// Kho trạng thái TẦNG 0 của bài hướng dẫn (design 4.8), cùng kiểu live-chat/unread-store.ts: file lá, chỉ
// import React. Nút nổi, khung chat, TourRoot đọc từ đây; bộ chạy (chunk lười) gọi endTour.

export type TourRun = {
  tourId: string;
  /** Bước xem tiếp ("Xem tiếp từ bước k"); null = bắt đầu từ đầu. */
  resumeStepId: string | null;
  /** Phần tử đang focus lúc bấm bắt đầu, để trả focus khi xong (AC-03.8). */
  returnFocus: HTMLElement | null;
  /** Tăng mỗi lần bắt đầu: chạy lại cùng một bài vẫn là một lượt mới. */
  nonce: number;
};

type State = { run: TourRun | null; chatOpen: boolean };

let state: State = { run: null, chatOpen: false };
let nonce = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getTourState = (): State => state;

export function startTour(tourId: string, resumeStepId: string | null = null): void {
  const active = typeof document === "undefined" ? null : document.activeElement;
  nonce += 1;
  state = {
    ...state,
    run: {
      tourId,
      resumeStepId,
      returnFocus: active instanceof HTMLElement && active !== document.body ? active : null,
      nonce,
    },
  };
  emit();
}

export function endTour(): void {
  if (state.run === null) return;
  state = { ...state, run: null };
  emit();
}

export function setChatOpen(chatOpen: boolean): void {
  if (state.chatOpen === chatOpen) return;
  state = { ...state, chatOpen };
  emit();
}

/** Chỉ dùng trong test. */
export function resetTourState(): void {
  state = { run: null, chatOpen: false };
  emit();
}

export const useTourRun = (): TourRun | null =>
  useSyncExternalStore(
    subscribe,
    () => state.run,
    () => null,
  );

export const useTourActive = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => state.run !== null,
    () => false,
  );

export const useChatOpen = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => state.chatOpen,
    () => false,
  );
