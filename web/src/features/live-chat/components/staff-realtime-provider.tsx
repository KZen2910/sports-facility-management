"use client";

import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { eventStream } from "@/lib/realtime/event-stream";
import { chatKeys, fetchInboxUnread } from "../api";
import { setStaffUnread, useStaffUnread } from "../unread-store";

// Luồng real-time cho mọi trang /staff/* (design live-chat 4.2, AC-06.1): MỘT luồng SSE, số CUỘC chưa đọc
// (khởi tạo từ /api/staff/inbox/unread rồi cập nhật theo sự kiện) cho huy hiệu "Hộp thư", và "(n)" ở
// đầu tiêu đề tab. Không âm thanh, không thông báo của hệ điều hành (AC-06.3). Đặt trong AreaGate nên
// chỉ Nhân viên / Quản lý tới được đây; chỉ gọi /api/staff/inbox/* và luồng SSE.

const REFRESH_DEBOUNCE_MS = 300;
const COUNT_PREFIX = /^\(\d+\)\s+/;

export const stripCount = (title: string): string => title.replace(COUNT_PREFIX, "");
export const titleWithCount = (title: string, count: number): string =>
  count > 0 ? `(${count}) ${stripCount(title)}` : stripCount(title);

/** Giữ "(n) " ở đầu tiêu đề tab, kể cả khi Next đổi tiêu đề lúc chuyển trang. */
function useTabTitleCount(count: number) {
  useEffect(() => {
    const apply = () => {
      const next = titleWithCount(document.title, count);
      if (document.title !== next) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = stripCount(document.title);
    };
  }, [count]);
}

export function StaffRealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const count = useStaffUnread();
  const unread = useQuery({
    queryKey: chatKeys.inboxUnread(),
    queryFn: ({ signal }) => fetchInboxUnread(signal),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (unread.data !== undefined) setStaffUnread(unread.data);
  }, [unread.data]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Số cuộc chưa đọc đếm ở máy chủ (không tính được từ một tin): tải lại gọn, gộp các sự kiện dồn dập
    const refresh = () => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        void queryClient.invalidateQueries({ queryKey: chatKeys.inboxUnread() });
        // Chỉ tải lại danh sách ĐANG HIỂN THỊ (trang / bộ lọc đang xem); các trang khác chỉ đánh dấu cũ
        void queryClient.invalidateQueries({
          queryKey: chatKeys.inboxAll(),
          refetchType: "active",
        });
      }, REFRESH_DEBOUNCE_MS);
    };
    const unsubscribe = eventStream.subscribe((event) => {
      if (
        event.type === "message" ||
        event.type === "conversation" ||
        event.type === "read" ||
        (event.type === "ready" && event.reconnected)
      ) {
        refresh();
      }
    }, "staff");
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
      setStaffUnread(0);
    };
  }, [queryClient]);

  useTabTitleCount(count);
  return children;
}
