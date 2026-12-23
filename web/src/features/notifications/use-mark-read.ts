"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { markAllRead, markRead } from "./api";
import { notificationErrorMessage } from "./messages";
import { notificationKeys } from "./query-keys";
import type { ListCache } from "./use-notification-stream";

// Đánh dấu đã đọc có cập nhật lạc quan (design 4, AC-02.3, AC-03.1, AC-03.2): giảm huy hiệu và đổi dòng
// ngay, máy chủ trả `unreadCount` thật thì lấy làm chuẩn, lỗi thì trả lại trạng thái cũ và báo bằng toast.

type Snapshot = { unread: number | undefined; list: ListCache | undefined };

async function begin(queryClient: QueryClient): Promise<Snapshot> {
  // Huỷ lần tải đang chạy để kết quả cũ không ghi đè trạng thái lạc quan
  await queryClient.cancelQueries({ queryKey: notificationKeys.all });
  return {
    unread: queryClient.getQueryData<number>(notificationKeys.unread()),
    list: queryClient.getQueryData<ListCache>(notificationKeys.list()),
  };
}

function restore(queryClient: QueryClient, snapshot: Snapshot | undefined): void {
  if (!snapshot) return;
  queryClient.setQueryData(notificationKeys.unread(), snapshot.unread);
  queryClient.setQueryData(notificationKeys.list(), snapshot.list);
}

function mapItems(
  list: ListCache | undefined,
  update: (readAt: string | null, id: number) => string | null,
): ListCache | undefined {
  if (!list) return list;
  return {
    ...list,
    pages: list.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => {
        const readAt = update(item.readAt, item.id);
        return readAt === item.readAt ? item : { ...item, readAt };
      }),
    })),
  };
}

/** Id lớn nhất đang có trong danh sách đã tải (gửi làm `upToId` cho "đánh dấu tất cả"). */
export function newestIdIn(list: ListCache | undefined): number | undefined {
  let max: number | undefined;
  for (const page of list?.pages ?? []) {
    for (const item of page.items) if (max === undefined || item.id > max) max = item.id;
  }
  return max;
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => markRead(id),
    onMutate: async (id): Promise<Snapshot> => {
      const snapshot = await begin(queryClient);
      const wasUnread = snapshot.list?.pages.some((page) =>
        page.items.some((item) => item.id === id && item.readAt === null),
      );
      const now = new Date().toISOString();
      queryClient.setQueryData(
        notificationKeys.list(),
        mapItems(snapshot.list, (readAt, itemId) =>
          itemId === id && readAt === null ? now : readAt,
        ),
      );
      if (wasUnread && snapshot.unread !== undefined) {
        queryClient.setQueryData(notificationKeys.unread(), Math.max(0, snapshot.unread - 1));
      }
      return snapshot;
    },
    onSuccess: (result) => {
      queryClient.setQueryData(notificationKeys.unread(), result.unreadCount);
    },
    onError: (error, _id, snapshot) => {
      restore(queryClient, snapshot);
      toast.error(notificationErrorMessage(error));
    },
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (upToId: number | undefined) => markAllRead(upToId),
    onMutate: async (): Promise<Snapshot> => {
      const snapshot = await begin(queryClient);
      const now = new Date().toISOString();
      queryClient.setQueryData(
        notificationKeys.list(),
        mapItems(snapshot.list, (readAt) => readAt ?? now),
      );
      queryClient.setQueryData(notificationKeys.unread(), 0);
      return snapshot;
    },
    onSuccess: (result) => {
      // Thông báo tới trong lúc bấm (id lớn hơn upToId) vẫn chưa đọc: máy chủ báo số thật
      queryClient.setQueryData(notificationKeys.unread(), result.unreadCount);
    },
    onError: (error, _vars, snapshot) => {
      restore(queryClient, snapshot);
      toast.error(notificationErrorMessage(error));
    },
  });
}
