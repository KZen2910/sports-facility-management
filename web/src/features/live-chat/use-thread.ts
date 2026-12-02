"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { eventStream } from "@/lib/realtime/event-stream";
import { chatKeys, fetchMessages, markRead, sendMessage } from "./api";
import { newClientMsgId } from "./client-id";
import { chatErrorMessage, errorCodeOf, isRetryable } from "./errors";
import { initialThread, seenMessageId, threadReducer } from "./messages-reducer";
import { setCustomerUnread } from "./unread-store";
import type { ChatMessage, ChatSide, Conversation } from "./types";

// Trạng thái một cuộc trò chuyện đang mở (khách ở widget, nhân viên ở Hộp thư): tin (trang mới nhất qua
// REST + tin tới qua SSE + tin đang gửi), tải tin cũ, gửi / gửi lại, "đã xem", đánh dấu đã đọc.

export const READ_DEBOUNCE_MS = 500;

export type SendOutcome =
  | { ok: true }
  /** Lỗi mạng / 5xx: tin ở lại dạng "Chưa gửi được", ô nhập không cần khôi phục. */
  | { ok: false; kept: true; message: string }
  /** Tin bị loại: trả nội dung về ô nhập và hiện lý do. */
  | { ok: false; kept: false; message: string; closed: boolean };

const isMine = (side: ChatSide) => (message: ChatMessage) =>
  side === "customer" ? message.sender?.role === "CUSTOMER" : message.sender?.role !== "CUSTOMER";

function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

type Options = {
  side: ChatSide;
  conversation: Conversation;
  /** Khung / trang đang hiện cuộc này (tin mới được đánh dấu đã đọc). */
  active: boolean;
};

export function useThread({ side, conversation, active }: Options) {
  const id = conversation.id;
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(threadReducer, initialThread);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const visible = useDocumentVisible();
  const open = conversation.status === "OPEN";

  const latest = useQuery({
    queryKey: chatKeys.latest(side, id),
    queryFn: ({ signal }) => fetchMessages(side, id, undefined, signal),
    // Tin mới đã có SSE; chỉ tải lại khi nối lại / resync (invalidate bên dưới)
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (!latest.data) return;
    dispatch({
      type: "LOAD_LATEST",
      messages: latest.data.data,
      hasMore: latest.data.meta.hasMore,
      nextBefore: latest.data.meta.nextBefore,
    });
  }, [latest.data]);

  // Mốc đã đọc của BÊN KIA: từ chi tiết cuộc, tăng thêm theo sự kiện `read`
  const otherReadFromDetail =
    side === "customer" ? conversation.staffLastReadId : conversation.customerLastReadId;
  const [otherReadFromEvents, setOtherReadFromEvents] = useState(0);
  const otherReadId = Math.max(otherReadFromDetail, otherReadFromEvents);

  useEffect(() => {
    const otherSide = side === "customer" ? "staff" : "customer";
    return eventStream.subscribe((event) => {
      switch (event.type) {
        case "message":
          if (event.message.conversationId === id)
            dispatch({ type: "RECEIVE", message: event.message });
          break;
        case "read":
          if (event.conversationId === id && event.side === otherSide) {
            setOtherReadFromEvents((current) => Math.max(current, event.upToId));
          }
          break;
        case "conversation":
          if (event.conversationId === id && event.action === "closed") {
            void queryClient.invalidateQueries({ queryKey: chatKeys.detail(side, id) });
          }
          break;
        case "ready":
          // Nối lại: tin bỏ lỡ đã được máy chủ gửi bù (Last-Event-ID); sự kiện tạm (đã xem, đóng cuộc)
          // thì không, nên tải lại chi tiết. Luồng mới / resync: tải lại cả tin.
          if (event.resync) {
            void queryClient.invalidateQueries({ queryKey: chatKeys.latest(side, id) });
            void queryClient.invalidateQueries({ queryKey: chatKeys.detail(side, id) });
          } else if (event.reconnected) {
            void queryClient.invalidateQueries({ queryKey: chatKeys.detail(side, id) });
          }
          break;
        default:
          break;
      }
    }, side);
  }, [side, id, queryClient]);

  // Đánh dấu đã đọc (debounce 500 ms) khi khung đang hiện, tab đang xem, cuộc còn mở
  const [readUpTo, setReadUpTo] = useState(
    side === "customer" ? conversation.customerLastReadId : conversation.staffLastReadId,
  );
  const lastOtherId = (() => {
    const mine = isMine(side);
    for (let i = state.messages.length - 1; i >= 0; i -= 1) {
      const message = state.messages[i];
      if (message.kind !== "SUMMARY" && !mine(message)) return message.id;
    }
    return 0;
  })();
  const shouldRead = active && visible && open && lastOtherId > readUpTo;
  useEffect(() => {
    if (!shouldRead) return;
    const timer = setTimeout(() => {
      markRead(side, id, lastOtherId)
        .then(() => {
          setReadUpTo((current) => Math.max(current, lastOtherId));
          if (side === "customer") setCustomerUnread(0);
        })
        .catch(() => {
          // Đánh dấu đã đọc là phụ: lỗi thì lần render sau (tin mới / mở lại khung) tự thử lại, không báo người dùng
        });
    }, READ_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [shouldRead, side, id, lastOtherId]);

  const pendingRef = useRef(state.pending);
  useEffect(() => {
    pendingRef.current = state.pending;
  });

  const send = useCallback(
    async (text: string, retryId?: string): Promise<SendOutcome> => {
      const clientMsgId = retryId ?? newClientMsgId();
      if (retryId) dispatch({ type: "SEND_RETRY", clientMsgId });
      else {
        dispatch({ type: "SEND_START", clientMsgId, text, createdAt: new Date().toISOString() });
      }
      try {
        const message = await sendMessage(side, id, { text, clientMsgId });
        dispatch({ type: "SEND_OK", message });
        return { ok: true };
      } catch (error) {
        const message = chatErrorMessage(error);
        if (isRetryable(error)) {
          dispatch({ type: "SEND_FAIL", clientMsgId });
          return { ok: false, kept: true, message };
        }
        dispatch({ type: "SEND_DROP", clientMsgId });
        const closed = errorCodeOf(error) === "CHAT_CLOSED";
        if (closed) void queryClient.invalidateQueries({ queryKey: chatKeys.detail(side, id) });
        return { ok: false, kept: false, message, closed };
      }
    },
    [side, id, queryClient],
  );

  const retrySend = useCallback(
    (clientMsgId: string) => {
      const pending = pendingRef.current.find((p) => p.clientMsgId === clientMsgId);
      if (pending) void send(pending.text, clientMsgId);
    },
    [send],
  );

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !state.hasMore || state.nextBefore === null) return;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await fetchMessages(side, id, state.nextBefore);
      dispatch({
        type: "LOAD_OLDER",
        messages: page.data,
        hasMore: page.meta.hasMore,
        nextBefore: page.meta.nextBefore,
      });
    } catch {
      setOlderError(true);
    } finally {
      setLoadingOlder(false);
    }
  }, [loadingOlder, state.hasMore, state.nextBefore, side, id]);

  const seenId = seenMessageId(state.messages, isMine(side), otherReadId);

  return {
    state,
    status:
      latest.isError && !state.loaded
        ? ("error" as const)
        : state.loaded
          ? ("ready" as const)
          : ("loading" as const),
    retry: () => void latest.refetch(),
    loadOlder,
    loadingOlder,
    olderError,
    send,
    retrySend,
    seenId,
  };
}
