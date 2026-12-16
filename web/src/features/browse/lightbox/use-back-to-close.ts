"use client";

import { useCallback, useEffect, useRef } from "react";

// Nút Back (điện thoại) đóng khung xem ảnh thay vì rời trang (venue-lightbox design 4.5, ADR-0035).
// Dùng MỘT mục lịch sử cùng URL: pushState không truyền url (không đổi đường dẫn, không thêm # hay ?), nên
// ISR và SEO không đổi; Next đã vá pushState để chép trạng thái nội bộ (__NA) vào mục mới.

type Options = { open: boolean; onClose: () => void };

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const entryOf = (state: unknown): string | undefined =>
  typeof state === "object" && state !== null && "sfcLightbox" in state
    ? String((state as { sfcLightbox: unknown }).sfcLightbox)
    : undefined;

export function useBackToClose({ open, onClose }: Options) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Mã mục lịch sử đang mở (null: chưa thêm / đã bỏ) và vị trí cuộn lúc mở
  const entry = useRef<string | null>(null);
  const scrollY = useRef(0);
  // back() đang chờ popstate: lần mở kế phải hoãn pushState, nếu không popstate cũ sẽ đóng nhầm khung mới
  const pendingBack = useRef(false);
  const pendingPush = useRef(false);

  const push = useCallback(() => {
    entry.current = newId();
    scrollY.current = window.scrollY;
    window.history.pushState({ sfcLightbox: entry.current }, "");
  }, []);

  // Nghe popstate suốt đời component (khung xem còn gắn sau lần mở đầu), kể cả lúc đang đóng
  useEffect(() => {
    const onPopState = () => {
      if (pendingBack.current) {
        pendingBack.current = false;
        if (pendingPush.current) {
          pendingPush.current = false;
          push();
        }
        return;
      }
      if (entry.current !== null && entryOf(window.history.state) !== entry.current) {
        entry.current = null; // Back đã bỏ mục này rồi, không gọi back() thêm
        onCloseRef.current();
        // Phòng hờ trình duyệt khôi phục cuộn khi popstate
        if (Math.abs(window.scrollY - scrollY.current) > 1) {
          window.scrollTo({ top: scrollY.current, behavior: "instant" });
        }
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [push]);

  useEffect(() => {
    if (!open) return;
    if (pendingBack.current) pendingPush.current = true;
    else push();

    return () => {
      pendingPush.current = false;
      // Đóng bằng Esc / Đóng / bấm nền: xoá mục lịch sử đã thêm, nhưng CHỈ khi đúng là mục của mình
      // (không lùi nhầm trang khi trạng thái lịch sử đã bị nơi khác đổi)
      if (entry.current !== null && entryOf(window.history.state) === entry.current) {
        pendingBack.current = true;
        window.history.back();
      }
      entry.current = null;
    };
  }, [open, push]);
}
