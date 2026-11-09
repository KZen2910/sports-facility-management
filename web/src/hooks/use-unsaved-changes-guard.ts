"use client";

import { useEffect } from "react";

/**
 * Hỏi trước khi tải lại / đóng tab khi còn thay đổi chưa lưu (AC-02.8): trình duyệt hiện hộp thoại
 * của chính nó (không đổi được câu chữ). Không chặn nút Back hay chuyển trang trong ứng dụng – App
 * Router không có API để chặn (TL-6, Q-QA-05).
 */
export function useUnsavedChangesGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Một số trình duyệt cũ chỉ hỏi khi returnValue được gán
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}
