"use client";

import { useEffect } from "react";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

export const UNSAVED_CONFIRM_MESSAGE = "Bạn có thay đổi chưa lưu. Rời trang?";

/** Click có phải điều hướng nội bộ sang trang khác không (loại: mở tab mới, phím bổ trợ, #hash, cùng URL). */
export function isLeavingClick(event: MouseEvent, current: Location): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(target instanceof HTMLAnchorElement)) return null;
  if (target.target && target.target !== "_self") return null;
  if (target.hasAttribute("download")) return null;
  const url = new URL(target.href, current.href);
  if (url.origin !== current.origin) return null;
  if (url.pathname === current.pathname && url.search === current.search) return null;
  return target;
}

/**
 * Cảnh báo rời trang khi form còn thay đổi chưa lưu (account-tabs Q13, TQ-4): trình duyệt hỏi khi tải
 * lại / đóng tab, và `confirm` khi bấm link nội bộ (tab, header). Không chặn được nút Back của trình
 * duyệt (App Router không có API) – giới hạn đã chấp nhận.
 */
export function useUnsavedGuard(dirty: boolean): void {
  useUnsavedChangesGuard(dirty);
  useEffect(() => {
    if (!dirty) return;
    const onClick = (event: MouseEvent) => {
      if (!isLeavingClick(event, window.location)) return;
      if (!window.confirm(UNSAVED_CONFIRM_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // Giai đoạn bắt (capture) để chạy trước trình xử lý của next/link
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [dirty]);
}
