import type { TourStep } from "../config";
import type { TourTarget } from "../targets";

// Tìm phần tử đích bằng thuộc tính data-tour (BR-13); không dùng class, chữ, thứ tự DOM.

/** Thuộc tính đánh dấu lớp hướng dẫn: bộ theo dõi hộp thoại bỏ qua phần tử có mặt trong lớp này. */
export const TOUR_LAYER_ATTR = "data-tour-layer";

/** Đang hiển thị: có hộp (getClientRects) và không nằm trong [inert] / [hidden]. */
export function isVisibleElement(element: Element): boolean {
  if (element.getClientRects().length === 0) return false;
  return element.closest("[inert], [hidden]") === null;
}

/** Phần tử ĐẦU TIÊN đang hiển thị với `data-tour="<name>"` (vài đích có 2 bản theo cỡ màn hình). */
export function findTarget(name: TourTarget, root: ParentNode = document): HTMLElement | null {
  const nodes = root.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  for (const node of nodes) if (isVisibleElement(node)) return node;
  return null;
}

export type ResolvedTarget = { element: HTMLElement; viaAlt: boolean };

/** Phần tử chính, không có / đang ẩn thì thử `alt` (QT-3). */
export function resolveTarget(
  step: Pick<TourStep, "target" | "alt">,
  root: ParentNode = document,
): ResolvedTarget | null {
  if (!step.target) return null;
  const main = findTarget(step.target, root);
  if (main) return { element: main, viaAlt: false };
  if (step.alt) {
    const alt = findTarget(step.alt, root);
    if (alt) return { element: alt, viaAlt: true };
  }
  return null;
}

/** Trang đang ở trạng thái rỗng / lỗi (data-tour-state trong main): không chờ, coi là không có (BR-10). */
export function hasEmptyOrErrorState(root: ParentNode = document): boolean {
  const scope = root.querySelector("main") ?? root;
  return scope.querySelector('[data-tour-state="empty"], [data-tour-state="error"]') !== null;
}

/** Hộp thoại Radix đang mở (không tính lớp hướng dẫn). */
export function openDialogs(root: ParentNode = document): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    ),
  ].filter((dialog) => dialog.closest(`[${TOUR_LAYER_ATTR}]`) === null);
}
