"use client";

import { ViewTransition, useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Khoá chuyển trang: hai đoạn đầu của đường dẫn (`/admin/bookings`, `/staff/inbox`, `/admin`).
 * Đổi query hay trang con cùng mục (vd. `/staff/inbox/5`) giữ nguyên khoá nên không remount, layout
 * con (luồng SSE hộp thư) không mất trạng thái (ux-power TL-10).
 */
export function sectionKey(pathname: string): string {
  return "/" + pathname.split("/").filter(Boolean).slice(0, 2).join("/");
}

const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "tel", "number", "password", "url"]);

/** Hạn chờ trang mới hiện h1 và ổn định (skeleton được thay bằng trang thật). */
export const FOCUS_WAIT_MS = 3000;

/**
 * Người dùng đang gõ chữ? Chỉ tính ô nhập dạng chữ, textarea, select, contenteditable. Phần tử nằm trong
 * khung đang đóng (Radix `data-state="closed"`, vd. khung Tìm nhanh còn chạy hiệu ứng đóng 100 ms) không
 * tính: nó sắp biến mất và đang trả focus, không phải người dùng đang gõ (ux-power TC-198).
 */
function isTyping(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('[role="dialog"][data-state="closed"]')) return false;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type);
  return (
    el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || el.isContentEditable
  );
}

/**
 * Focus `main h1` của trang mới. Trang có thể còn đang hiện skeleton nên theo dõi tối đa 3 giây:
 * - h1 chưa có thì chờ (MutationObserver);
 * - h1 đã focus bị gỡ khỏi DOM (skeleton được thay) và focus rơi về `body` thì focus h1 mới;
 * - dừng ngay nếu người dùng đang gõ, hoặc đã tự focus vào nội dung trang mới.
 * `tabindex="-1"` chỉ được thêm (và gỡ khi blur) nếu h1 chưa có sẵn; h1 của PageHeader tự quản lý. Trả
 * về hàm dọn dẹp.
 */
function focusHeadingWhenReady(): () => void {
  let focused: HTMLElement | null = null;
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    document.removeEventListener("focusin", onFocusIn, true);
  };
  const focusHeading = (heading: HTMLElement) => {
    focused = heading;
    if (!heading.hasAttribute("tabindex")) {
      heading.setAttribute("tabindex", "-1");
      heading.addEventListener("blur", () => heading.removeAttribute("tabindex"), { once: true });
    }
    heading.focus({ preventScroll: true });
  };
  const tick = () => {
    const heading = document.querySelector<HTMLElement>("main h1");
    if (!focused) {
      if (!heading) return;
      if (isTyping()) return stop();
      return focusHeading(heading);
    }
    if (focused.isConnected) return;
    // h1 đã focus bị gỡ: chỉ lấy lại focus nếu nó rơi về body (người dùng chưa đi đâu khác)
    if (document.activeElement !== document.body) return stop();
    if (heading) focusHeading(heading);
  };
  // Người dùng chủ động focus vào nội dung trang mới trong lúc chờ: huỷ, không giật focus
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (target instanceof Element && target !== focused && target.closest("main")) stop();
  };
  const observer = new MutationObserver(tick);
  const timer = setTimeout(stop, FOCUS_WAIT_MS);
  document.addEventListener("focusin", onFocusIn, true);
  observer.observe(document.body, { childList: true, subtree: true });
  tick();
  return stop;
}

/**
 * Chuyển trang mượt bằng View Transitions của React (ux-power PR-3, AC-06). Chỉ bọc VÙNG NỘI DUNG của
 * khu riêng tư; header và menu nằm ngoài nên đứng yên. Trình duyệt không hỗ trợ thì React bỏ qua.
 * Sau khi đổi mục (không phải lần tải đầu) focus `main h1` để người dùng bàn phím / đọc màn hình
 * biết đã sang trang mới (AC-06.4). Không import ở trang công khai (BR-19).
 */
export function RouteTransition({ children }: { children: ReactNode }) {
  const key = sectionKey(usePathname());
  const previous = useRef(key);

  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    return focusHeadingWhenReady();
  }, [key]);

  return (
    <ViewTransition key={key} enter="vt-page" exit="vt-page" default="none">
      {children}
    </ViewTransition>
  );
}
