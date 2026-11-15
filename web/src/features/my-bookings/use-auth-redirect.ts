"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isAuthError } from "./errors";

/**
 * Phiên hết (401 UNAUTHORIZED / SESSION_EXPIRED) khi đang ở trang → chuyển
 * /login?next=<trang đang mở, kèm tab và trang> để đăng nhập lại rồi quay về đúng chỗ.
 * Dùng chung cho danh sách đơn (lỗi query) và hộp huỷ đơn (lỗi mutation). Trả true khi `error` là
 * lỗi phiên để màn hình giữ skeleton thay vì hiện khối lỗi trong lúc chuyển trang.
 */
export function useAuthRedirect(error: unknown): boolean {
  const router = useRouter();
  const authError = isAuthError(error);
  useEffect(() => {
    if (!authError) return;
    const { pathname, search } = window.location;
    router.push(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`);
  }, [authError, router]);
  return authError;
}
