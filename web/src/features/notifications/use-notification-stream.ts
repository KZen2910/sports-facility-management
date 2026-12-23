"use client";

import type { Role } from "@/lib/roles";
import { useEffect } from "react";
import { useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { eventStream, type StreamEvent } from "@/lib/realtime/event-stream";
import { notificationKeys, NOTIFICATIONS_KEY } from "./query-keys";
import type { NotificationDto, NotificationsPage } from "./types";

export type ListCache = InfiniteData<NotificationsPage, unknown>;

const hasItem = (cache: ListCache | undefined, id: number): boolean =>
  cache?.pages.some((page) => page.items.some((item) => item.id === id)) ?? false;

/** Thông báo mới tới qua SSE: huy hiệu +1 và chèn lên đầu trang đầu của danh sách (bỏ qua nếu id đã có). */
export function applyIncoming(queryClient: QueryClient, incoming: NotificationDto): void {
  const listKey = notificationKeys.list();
  const list = queryClient.getQueryData<ListCache>(listKey);
  if (hasItem(list, incoming.id)) return;
  if (incoming.readAt === null) {
    const unreadKey = notificationKeys.unread();
    const current = queryClient.getQueryData<number>(unreadKey);
    // Chưa có số (đang lỗi / chưa tải xong): để lần tải kế tiếp tự đếm đúng, không tự đặt "1"
    if (current === undefined) void queryClient.invalidateQueries({ queryKey: unreadKey });
    else queryClient.setQueryData<number>(unreadKey, current + 1);
  }
  if (list && list.pages.length > 0) {
    const [first, ...rest] = list.pages;
    queryClient.setQueryData<ListCache>(listKey, {
      ...list,
      pages: [{ ...first, items: [incoming, ...first.items] }, ...rest],
    });
  }
}

/** Xử lý một sự kiện SSE liên quan đến thông báo (tách ra để test không cần hook). */
export function handleStreamEvent(queryClient: QueryClient, event: StreamEvent): void {
  switch (event.type) {
    case "notification":
      applyIncoming(queryClient, event.notification);
      break;
    case "ready":
      // Nối lại sau khi ngắt: có thể đã lỡ thông báo, tải lại số và danh sách đang mở
      if (event.reconnected) void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      break;
    case "session-expired":
      queryClient.removeQueries({ queryKey: NOTIFICATIONS_KEY });
      break;
    default:
      break;
  }
}

/**
 * Nhận thông báo real-time qua luồng SSE dùng chung của tab (`/api/chat/stream`, ADR-0042). Cả khách và
 * nhân viên / Quản lý đều đăng ký. Không âm thanh, không Notification API. Khi luồng không mở được thì
 * đã có làm mới 60 giây ở `useUnreadCount` (BR-10).
 */
export function useNotificationStream(role: Role): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    return eventStream.subscribe(
      (event) => handleStreamEvent(queryClient, event),
      role === "CUSTOMER" ? "customer" : "staff",
    );
  }, [queryClient, role]);
}
