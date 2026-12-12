import { useSyncExternalStore } from "react";

// Môn của quả bóng trang trí (nút Sáng / Tối, bóng xoay của thanh tải; ui-shell BR-05). Biến module,
// KHÔNG lưu: tải lại là bóng đá. Server và lần hydrate đầu luôn là "football" nên không lệch hydration.

export const BALL_SPORTS = ["football", "pickleball", "badminton"] as const;
export type BallSport = (typeof BALL_SPORTS)[number];

let current: BallSport = "football";
const listeners = new Set<() => void>();

export function getSport(): BallSport {
  return current;
}

/** Chuyển sang môn kế tiếp (bóng đá → pickleball → cầu lông → bóng đá) và báo cho mọi nơi đang dùng. */
export function nextSport(): BallSport {
  const index = BALL_SPORTS.indexOf(current);
  current = BALL_SPORTS[(index + 1) % BALL_SPORTS.length] ?? "football";
  listeners.forEach((listener) => listener());
  return current;
}

/** Chỉ cho test: về bóng đá. */
export function resetSport(): void {
  current = "football";
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getServerSnapshot = (): BallSport => "football";

export function useBallSport(): BallSport {
  return useSyncExternalStore(subscribe, getSport, getServerSnapshot);
}
