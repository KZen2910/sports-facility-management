"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchUnreadCount } from "./api";
import { notificationKeys } from "./query-keys";

/** Làm mới số chưa đọc mỗi 60 giây khi tab đang hiện (BR-09). */
export const UNREAD_REFRESH_MS = 60_000;

/**
 * Số thông báo chưa đọc cho huy hiệu (design 4, BR-09): tải lúc vào trang, mỗi 60 giây khi tab hiện (dừng
 * khi tab ẩn), tải lại khi cửa sổ lấy lại focus. Lỗi thì trả `undefined` (không huy hiệu, không toast,
 * AC-01.5) và lần làm mới kế tiếp thử lại; không thử lại ngay vì đã có chu kỳ 60 giây.
 */
export function useUnreadCount() {
  const query = useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: ({ signal }) => fetchUnreadCount(signal),
    staleTime: 0,
    retry: false,
    refetchInterval: UNREAD_REFRESH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  return {
    /** `undefined` khi chưa có hoặc lỗi (data cũ của lần trước không được giữ khi lần mới lỗi). */
    count: query.isError ? undefined : query.data,
    refetch: query.refetch,
  };
}
