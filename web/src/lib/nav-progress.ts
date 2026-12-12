import { MOTION_MS } from "./motion-timing";

// Kho thuần (không React) cho thanh tải chuyển trang (ui-shell US-05). Máy trạng thái:
//   idle     không hiện gì
//   pending  đã bấm, chưa tới 300ms: chưa hiện (trang nhanh thì không bao giờ thấy thanh)
//   visible  quá 300ms mà chưa xong: thanh + bóng xoay
//   fading   xong khi đang visible: thanh tới 100% rồi mờ 200ms
// start() do onRouterTransitionStart của Next gọi; done() do <NavProgress> gọi khi pathname / search đổi.

export type NavPhase = "idle" | "pending" | "visible" | "fading";
export type NavProgressState = { phase: NavPhase };

export const SHOW_DELAY_MS = MOTION_MS.progressDelay;
export const FADE_MS = MOTION_MS.progressFade;
export const GIVE_UP_MS = MOTION_MS.progressTimeout;

let state: NavProgressState = { phase: "idle" };
let showTimer: ReturnType<typeof setTimeout> | undefined;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;
let giveUpTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(phase: NavPhase) {
  if (state.phase === phase) return;
  state = { phase };
  listeners.forEach((listener) => listener());
}

function clearTimers() {
  clearTimeout(showTimer);
  clearTimeout(fadeTimer);
  clearTimeout(giveUpTimer);
  showTimer = fadeTimer = giveUpTimer = undefined;
}

/** Đích điều hướng trùng trang đang ở (chỉ khác #hash, hoặc bấm lại link trang hiện tại)? */
export function isSameTarget(url: string, currentHref: string): boolean {
  try {
    const target = new URL(url, currentHref);
    const current = new URL(currentHref);
    return (
      target.origin === current.origin &&
      target.pathname + target.search === current.pathname + current.search
    );
  } catch {
    return false;
  }
}

function armGiveUp() {
  clearTimeout(giveUpTimer);
  giveUpTimer = setTimeout(() => {
    clearTimers();
    set("idle");
  }, GIVE_UP_MS);
}

/**
 * Địa chỉ của trang đã vào xong gần nhất. Back / Forward (type "traverse") được Next báo SAU khi trình duyệt đã
 * đổi `window.location` sang trang đích, nên so đích với `window.location` luôn trùng và bỏ nhầm lượt: phải
 * so với trang đang rời đi.
 */
let settledHref: string | undefined;

/** Loại lượt chuyển trang Next báo cho `onRouterTransitionStart`. */
export type RouterTransitionType = "push" | "replace" | "traverse";

/** Bắt đầu một lượt chuyển trang. Bỏ qua khi đích trùng trang đang rời đi. */
export function start(url: string, type?: RouterTransitionType): void {
  if (typeof window !== "undefined") {
    const leaving = type === "traverse" ? settledHref : window.location.href;
    if (leaving !== undefined && isSameTarget(url, leaving)) return;
    if (type !== "traverse") settledHref = window.location.href;
  }
  if (state.phase === "visible") {
    armGiveUp(); // đang hiện: giữ nguyên, chỉ đặt lại hạn 15 giây
    return;
  }
  if (state.phase === "pending") {
    armGiveUp();
    return;
  }
  clearTimers();
  set("pending");
  showTimer = setTimeout(() => {
    if (state.phase === "pending") set("visible");
  }, SHOW_DELAY_MS);
  armGiveUp();
}

/** Trang mới đã vào (pathname / search đổi). */
export function done(): void {
  if (typeof window !== "undefined") settledHref = window.location.href;
  if (state.phase === "pending") {
    clearTimers();
    set("idle"); // nhanh hơn 300ms: chưa từng hiện
    return;
  }
  if (state.phase === "visible") {
    clearTimers();
    set("fading");
    fadeTimer = setTimeout(() => set("idle"), FADE_MS);
  }
}

export const getState = (): NavProgressState => state;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Chỉ cho test. */
export function reset(): void {
  settledHref = undefined;
  clearTimers();
  state = { phase: "idle" };
  listeners.forEach((listener) => listener());
}
