import { MOTION_MS, REVEAL_MAX_STEPS } from "./motion-timing";

// Hàm thuần cho hiệu ứng hiện dần khi cuộn (ui-shell US-06), tách khỏi DOM để test không cần trình duyệt.

/** Khối đang ở dưới màn hình (mép trên không thấp hơn đáy khung nhìn) mới được ẩn chờ cuộn tới. */
export function shouldDefer(rect: { top: number }, viewportHeight: number): boolean {
  return rect.top >= viewportHeight;
}

/** Độ trễ (ms) của phần tử thứ `index` trong cùng một lô: 0, 60, … tối đa 6 bậc rồi giữ nguyên. */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), REVEAL_MAX_STEPS) * MOTION_MS.revealStagger;
}
