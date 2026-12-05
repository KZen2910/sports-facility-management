import type { TourStep } from "../config";
import {
  hasEmptyOrErrorState,
  openDialogs,
  resolveTarget,
  type ResolvedTarget,
} from "./resolve-target";

export const TARGET_TIMEOUT_MS = 5000;
/**
 * Bước `inDialog`: người dùng vừa bấm nút mở hộp thoại thì hộp mở sau vài khung hình. Chờ chừng này mới
 * kết luận "chưa có hộp thoại" (không chờ trọn 5 giây khi người dùng bấm Tiếp mà chưa mở hộp).
 */
export const DIALOG_GRACE_MS = 600;

export type WaitResult =
  { kind: "found"; target: ResolvedTarget } | { kind: "missing" } | { kind: "aborted" };

/**
 * Chờ phần tử đích (design 4.5 / 4.6): thấy → trả ngay; trang rỗng / lỗi → missing ngay; đang tải thì
 * chờ MutationObserver tối đa 5 giây. Huỷ bằng AbortSignal (đổi bước, thoát bài).
 */
export function waitForTarget(
  step: Pick<TourStep, "target" | "alt" | "inDialog">,
  options: { signal: AbortSignal; timeoutMs?: number; graceMs?: number; root?: Document },
): Promise<WaitResult> {
  const root = options.root ?? document;
  const timeoutMs = options.timeoutMs ?? TARGET_TIMEOUT_MS;
  const graceMs = options.graceMs ?? DIALOG_GRACE_MS;

  return new Promise<WaitResult>((resolve) => {
    if (options.signal.aborted) return resolve({ kind: "aborted" });
    const startedAt = Date.now();
    let settled = false;
    let observer: MutationObserver | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const finish = (result: WaitResult) => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      timers.forEach(clearTimeout);
      options.signal.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = () => finish({ kind: "aborted" });

    const check = () => {
      if (settled) return;
      const target = resolveTarget(step, root);
      if (target) return finish({ kind: "found", target });
      if (hasEmptyOrErrorState(root)) return finish({ kind: "missing" });
      if (step.inDialog && openDialogs(root).length === 0 && Date.now() - startedAt >= graceMs) {
        finish({ kind: "missing" });
      }
    };

    options.signal.addEventListener("abort", onAbort);
    check();
    if (settled) return;
    observer = new MutationObserver(check);
    observer.observe(root.body, { subtree: true, childList: true, attributes: true });
    timers.push(setTimeout(() => finish({ kind: "missing" }), timeoutMs));
    if (step.inDialog) timers.push(setTimeout(check, graceMs));
  });
}
