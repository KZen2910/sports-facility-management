"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { markAllRead, markRead } from "./api";
import { notificationErrorMessage } from "./messages";
import { notificationKeys } from "./query-keys";
import type { ListCache } from "./use-notification-stream";

// Đánh dấu đã đọc có cập nhật lạc quan (design 4, AC-02.3, AC-03.1, AC-03.2): giảm huy hiệu và đổi dòng
// ngay, máy chủ trả `unreadCount` thật thì lấy làm chuẩn, lỗi thì trả lại trạng thái cũ và báo bằng toast.

/** Khoá chung của mọi lệnh đánh dấu đã đọc: để biết còn lệnh khác đang chạy không. */
const MARK_KEY = [...notificationKeys.all, "mark"] as const;

type Context = {
  /** Số chưa đọc trước khi thao tác (dùng khôi phục của "đánh dấu tất cả"). */
  unread: number | undefined;
  /** Các dòng CHÍNH lệnh này vừa chuyển từ chưa đọc sang đã đọc: chỉ khôi phục đúng các dòng đó. */
  flipped: number[];
};

/** Chỉ huỷ lần tải SỐ chưa đọc đang chạy (kết quả cũ không ghi đè); danh sách không bị huỷ. */
async function begin(queryClient: QueryClient): Promise<number | undefined> {
  await queryClient.cancelQueries({ queryKey: notificationKeys.unread() });
  return queryClient.getQueryData<number>(notificationKeys.unread());
}

/** Cập nhật danh sách từ giá trị HIỆN TẠI của cache (không ghi đè bằng ảnh chụp cũ). */
function updateList(queryClient: QueryClient, update: (list: ListCache) => ListCache): void {
  queryClient.setQueryData<ListCache>(notificationKeys.list(), (list) =>
    list ? update(list) : list,
  );
}

function unreadIdsIn(list: ListCache | undefined): number[] {
  return (
    list?.pages.flatMap((page) => page.items.filter((i) => i.readAt === null).map((i) => i.id)) ??
    []
  );
}

function setReadAt(list: ListCache, ids: ReadonlySet<number>, readAt: string | null): ListCache {
  return {
    ...list,
    pages: list.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        ids.has(item.id) && item.readAt !== readAt ? { ...item, readAt } : item,
      ),
    })),
  };
}

/** Còn lệnh đánh dấu khác đang chạy (ngoài lệnh vừa xong): bỏ qua số chưa đọc cũ của máy chủ. */
const hasOtherMutation = (queryClient: QueryClient): boolean =>
  queryClient.isMutating({ mutationKey: MARK_KEY }) > 1;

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
    mutationKey: MARK_KEY,
    mutationFn: (id: number) => markRead(id),
    onMutate: async (id): Promise<Context> => {
      const unread = await begin(queryClient);
      const wasUnread = unreadIdsIn(
        queryClient.getQueryData<ListCache>(notificationKeys.list()),
      ).includes(id);
      const flipped = wasUnread ? [id] : [];
      updateList(queryClient, (list) =>
        setReadAt(list, new Set(flipped), new Date().toISOString()),
      );
      if (wasUnread) {
        queryClient.setQueryData<number>(notificationKeys.unread(), (current) =>
          current === undefined ? current : Math.max(0, current - 1),
        );
      }
      return { unread, flipped };
    },
    onSuccess: (result) => {
      if (hasOtherMutation(queryClient)) return;
      queryClient.setQueryData(notificationKeys.unread(), result.unreadCount);
    },
    onError: (error, _id, context) => {
      if (context) {
        // Chỉ trả lại ĐÚNG dòng này (+1 huy hiệu), không đụng thay đổi của lệnh khác
        updateList(queryClient, (list) => setReadAt(list, new Set(context.flipped), null));
        if (context.flipped.length > 0) {
          queryClient.setQueryData<number>(notificationKeys.unread(), (current) =>
            current === undefined ? current : current + context.flipped.length,
          );
        }
      }
      toast.error(notificationErrorMessage(error));
    },
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: MARK_KEY,
    mutationFn: (upToId: number | undefined) => markAllRead(upToId),
    onMutate: async (): Promise<Context> => {
      const unread = await begin(queryClient);
      const flipped = unreadIdsIn(queryClient.getQueryData<ListCache>(notificationKeys.list()));
      updateList(queryClient, (list) =>
        setReadAt(list, new Set(flipped), new Date().toISOString()),
      );
      queryClient.setQueryData(notificationKeys.unread(), 0);
      return { unread, flipped };
    },
    onSuccess: (result) => {
      // Thông báo tới trong lúc bấm (id lớn hơn upToId) vẫn chưa đọc: máy chủ báo số thật
      if (hasOtherMutation(queryClient)) return;
      queryClient.setQueryData(notificationKeys.unread(), result.unreadCount);
    },
    onError: (error, _vars, context) => {
      if (context) {
        updateList(queryClient, (list) => setReadAt(list, new Set(context.flipped), null));
        queryClient.setQueryData(notificationKeys.unread(), context.unread);
      }
      toast.error(notificationErrorMessage(error));
    },
  });
}
