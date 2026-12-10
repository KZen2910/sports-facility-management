"use client";

import { useEffect, useRef } from "react";
import { getTourState } from "@/features/guided-tours/tour-store";

// Phím tắt Ctrl+K / Cmd+K (design ux-power 4.2, BR-08). Nghe `keydown` trên window ở pha capture để
// nhận cả khi con trỏ đang trong ô nhập. Chỉ gắn khi người dùng là Quản lý / Nhân viên: Khách không gọi
// hook này nên Ctrl+K của trình duyệt (focus thanh tìm kiếm) không bị chặn (AC-02.4).

/** Thuộc tính đánh dấu khung Tìm nhanh, để không coi nó là "hộp thoại khác". */
export const QUICK_SEARCH_ATTR = "data-quick-search";

const MODAL_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[role="dialog"][aria-modal="true"]',
  '[role="alertdialog"][aria-modal="true"]',
].join(",");

export function isQuickSearchKey(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

/** Đang có hộp thoại modal KHÁC (xác nhận huỷ, dời đơn, bảng chi tiết) hoặc bước hướng dẫn đang mở. */
export function hasOtherModal(): boolean {
  if (getTourState().run !== null) return true;
  return Array.from(document.querySelectorAll(MODAL_SELECTOR)).some(
    (element) => !element.closest(`[${QUICK_SEARCH_ATTR}]`),
  );
}

export function useQuickSearchHotkey(onToggle: () => void): void {
  const toggle = useRef(onToggle);
  useEffect(() => {
    toggle.current = onToggle;
  });
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!isQuickSearchKey(event) || event.isComposing) return;
      // Có hộp thoại khác: bỏ qua hẳn (không chặn phím của trình duyệt, không mở khung)
      if (hasOtherModal()) return;
      // Luôn chặn phím của trình duyệt (kể cả khi giữ phím) nhưng chỉ đóng / mở một lần mỗi lần bấm
      event.preventDefault();
      if (!event.repeat) toggle.current();
    };
    window.addEventListener("keydown", handler, { capture: true });
    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, []);
}
