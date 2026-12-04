// Vòng Tab mềm + phím tắt của bong bóng (design 4.7, AC-06.1). Không phải bẫy focus cứng: focus đang ở
// chỗ khác trên trang thì không kéo về, nên người dùng thao tác trang bình thường (WCAG 2.1.2).

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const focusablesIn = (root: Element): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.getClientRects().length > 0 && !element.closest("[inert]"),
  );

export type KeyContext = {
  getTarget: () => HTMLElement | null;
  getBubble: () => HTMLElement | null;
  /** Có hộp thoại lạ (không chứa đích) đang mở. */
  hasForeignDialog: () => boolean;
  onExit: () => void;
  onNext: () => void;
  onBack: () => void;
};

/** Tạo listener keydown cho `window` pha capture (chạy trước DismissableLayer của Radix). */
export function createKeyHandler(context: KeyContext): (event: KeyboardEvent) => void {
  const focusTarget = (target: HTMLElement, last: boolean) => {
    const inside = focusablesIn(target);
    if (inside.length > 0) {
      (last ? inside[inside.length - 1] : inside[0]).focus();
      return;
    }
    // Đích không focus được: đặt tạm tabindex="-1" (gỡ khi rời bước, ở tour-runner)
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus();
  };

  return (event) => {
    const bubble = context.getBubble();
    if (!bubble) return;
    const target = context.getTarget();
    const active = document.activeElement;
    const inBubble = !!active && bubble.contains(active);
    const inTarget = !!active && !!target && target.contains(active);
    const onBody = !active || active === document.body;

    if (event.key === "Escape") {
      if (event.defaultPrevented || event.isComposing) return;
      if (context.hasForeignDialog()) return;
      if (inBubble || inTarget || onBody) {
        event.preventDefault();
        event.stopPropagation();
        context.onExit();
      }
      return;
    }

    if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && inBubble) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "ArrowRight") context.onNext();
      else context.onBack();
      return;
    }

    if (event.key !== "Tab" || !target) return;
    const bubbleItems = focusablesIn(bubble);
    if (bubbleItems.length === 0) return;
    const firstBubble = bubbleItems[0];
    const lastBubble = bubbleItems[bubbleItems.length - 1];
    const targetItems = focusablesIn(target);
    const firstTarget = targetItems[0];
    const lastTarget = targetItems[targetItems.length - 1];

    if (inBubble) {
      if (!event.shiftKey && active === lastBubble) {
        event.preventDefault();
        focusTarget(target, false);
      } else if (event.shiftKey && (active === bubble || active === firstBubble)) {
        event.preventDefault();
        focusTarget(target, true);
      }
      return;
    }
    if (inTarget) {
      const atEnd = targetItems.length === 0 ? true : active === lastTarget;
      const atStart = targetItems.length === 0 ? true : active === firstTarget || active === target;
      if (!event.shiftKey && atEnd) {
        event.preventDefault();
        firstBubble.focus();
      } else if (event.shiftKey && atStart) {
        event.preventDefault();
        lastBubble.focus();
      }
    }
  };
}
