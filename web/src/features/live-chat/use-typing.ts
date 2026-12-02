"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { eventStream } from "@/lib/realtime/event-stream";
import { sendTyping } from "./api";
import type { ChatSide } from "./types";

// "Đang gõ…" (design live-chat 2.2, BR-07): gửi tối đa 1 lần / 3 giây khi đang gõ; bên nhận tự tắt sau
// 5 giây không có `typing` mới, hoặc khi nhận tin của chính người đó.

export const TYPING_SEND_INTERVAL_MS = 3000;
export const TYPING_HIDE_MS = 5000;

/** Hàm gọi mỗi lần người dùng gõ; tự giới hạn tần suất, bỏ qua lỗi (không ghi DB, không quan trọng). */
export function useTypingSender(side: ChatSide, conversationId: number, enabled: boolean) {
  const last = useRef(0);
  return useCallback(() => {
    if (!enabled) return;
    const now = Date.now();
    if (now - last.current < TYPING_SEND_INTERVAL_MS) return;
    last.current = now;
    sendTyping(side, conversationId).catch(() => {
      // "Đang gõ" chỉ là tín hiệu tạm, không ghi DB: mất một lần không ảnh hưởng gì, không báo lỗi
    });
  }, [side, conversationId, enabled]);
}

/**
 * Tên người ở phía bên kia đang gõ, hoặc null. Phía khách máy chủ không gửi tên nhân viên nên hiện
 * "Nhân viên"; phía nhân viên tên null (khách) hiện "Khách". Phía mình gõ không hiện (máy chủ đã lọc).
 */
export function useTypingIndicator(side: ChatSide, conversationId: number): string | null {
  const [name, setName] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const otherSide = side === "customer" ? "staff" : "customer";
    const stop = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      setName(null);
    };
    const unsubscribe = eventStream.subscribe((event) => {
      if (event.type === "typing" && event.conversationId === conversationId) {
        if (event.side !== otherSide) return;
        setName(event.name ?? (side === "customer" ? "Nhân viên" : "Khách"));
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = setTimeout(stop, TYPING_HIDE_MS);
      } else if (event.type === "message" && event.message.conversationId === conversationId) {
        const fromOther = (event.message.sender?.role === "CUSTOMER") === (side === "staff");
        if (fromOther) stop();
      } else if (
        event.type === "conversation" &&
        event.conversationId === conversationId &&
        event.action === "closed"
      ) {
        stop();
      }
    }, side);
    return () => {
      unsubscribe();
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [side, conversationId]);

  return name;
}
