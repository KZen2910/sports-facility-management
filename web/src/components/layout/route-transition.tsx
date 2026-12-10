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

function isTyping(): boolean {
  const el = document.activeElement;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

/**
 * Focus `main h1` của trang mới. Trang có thể còn đang hiện skeleton (chưa có h1) nên chờ tối đa 3 giây;
 * không giật focus nếu người dùng đã đang gõ vào ô nhập. Trả về hàm dọn dẹp.
 */
function focusHeadingWhenReady(): () => void {
  let observer: MutationObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    observer?.disconnect();
    clearTimeout(timer);
  };
  const tryFocus = (): boolean => {
    const heading = document.querySelector<HTMLElement>("main h1");
    if (!heading) return false;
    stop();
    if (isTyping()) return true;
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
    heading.addEventListener("blur", () => heading.removeAttribute("tabindex"), { once: true });
    return true;
  };
  if (!tryFocus()) {
    observer = new MutationObserver(tryFocus);
    observer.observe(document.body, { childList: true, subtree: true });
    timer = setTimeout(stop, 3000);
  }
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
