"use client";

import { useEffect, useState } from "react";
import { replaceUrl } from "@/lib/url-history";

/** Giá trị tham số URL bật hộp thoại ("?create=1"). */
export const OPEN_PARAM_VALUE = "1";

/**
 * Trang mở sẵn một hộp thoại khi URL có `?<name>=1` (lối tắt từ khung Tìm nhanh: "Thêm nhân viên",
 * "Xuất báo cáo Excel"). Chỉ đọc MỘT LẦN lúc trang dựng, rồi xoá tham số khỏi URL bằng replaceState để
 * tải lại trang hay quay lại không tự mở hộp nữa. Trang gọi hook này chạy ở trình duyệt (sau Suspense),
 * không render trên server.
 */
export function useOpenFromParam(name: string): boolean {
  const [initial] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).getAll(name).join() === OPEN_PARAM_VALUE,
  );
  useEffect(() => {
    if (!initial) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(name);
    replaceUrl(`${url.pathname}${url.search}${url.hash}`);
  }, [initial, name]);
  return initial;
}
