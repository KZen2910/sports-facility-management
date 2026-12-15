// Rung điện thoại bằng navigator.vibrate (ui-polish-2 4.4, BR-07). Mọi lỗi bị nuốt: rung chỉ là phản
// hồi phụ, không được làm hỏng việc check-in.

export type HapticKind = "valid" | "success" | "error";

export const PATTERNS: Record<HapticKind, number | number[]> = {
  valid: 50,
  success: 200,
  error: [100, 80, 100],
};

/** iOS Safari không có navigator.vibrate: công tắc Rung sẽ bị khoá. */
export function canVibrate(): boolean {
  return typeof navigator !== "undefined" && "vibrate" in navigator;
}

/** Rung theo kiểu; bỏ qua khi máy không hỗ trợ hoặc tab đang ẩn. */
export function vibrate(kind: HapticKind): void {
  if (!canVibrate()) return;
  if (typeof document !== "undefined" && document.hidden) return;
  try {
    const pattern = PATTERNS[kind];
    navigator.vibrate(Array.isArray(pattern) ? [...pattern] : pattern);
  } catch {
    // bỏ qua
  }
}
