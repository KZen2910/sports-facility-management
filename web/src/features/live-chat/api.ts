"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  ChatMessage,
  ChatSide,
  Conversation,
  HistoryItem,
  InboxItem,
  InboxMeta,
  MessagesPage,
  StaffConversation,
  StartData,
  UnreadData,
} from "./types";

// Gọi API chat (design live-chat 2.2). Khách: /api/chat/*; nhân viên / Quản lý: /api/staff/inbox/*.
// Mọi query key bắt đầu bằng "chat": startSession / đăng xuất xoá cache có key đó (BR-14).

export const CHAT_KEY = ["chat"] as const;
export const chatKeys = {
  start: (slug: string | null) => [...CHAT_KEY, "start", slug] as const,
  history: () => [...CHAT_KEY, "history"] as const,
  detail: (side: ChatSide, id: number) => [...CHAT_KEY, side, "detail", id] as const,
  latest: (side: ChatSide, id: number) => [...CHAT_KEY, side, "latest", id] as const,
  inbox: (status: string, venueId: number | null, page: number) =>
    [...CHAT_KEY, "staff", "inbox", status, venueId, page] as const,
  inboxAll: () => [...CHAT_KEY, "staff", "inbox"] as const,
  inboxUnread: () => [...CHAT_KEY, "staff", "unread"] as const,
};

const base = (side: ChatSide) => (side === "customer" ? "/api/chat" : "/api/staff/inbox");
const fresh = (signal?: AbortSignal) => ({ signal, cache: "no-store" as const });

export const MESSAGES_PAGE = 30;

export function fetchStart(slug: string | null, signal?: AbortSignal) {
  const query = slug ? `?venueSlug=${encodeURIComponent(slug)}` : "";
  return apiFetch<{ data: StartData }>(`/api/chat/start${query}`, fresh(signal)).then(
    (r) => r.data,
  );
}

export type CreateInput = {
  venueId: number;
  text: string;
  clientMsgId: string;
  summary?: string[];
};

export function createConversation(input: CreateInput) {
  return apiFetch<{ data: { conversation: Conversation; messages: ChatMessage[] } }>(
    "/api/chat/conversations",
    { method: "POST", json: input },
  ).then((r) => r.data);
}

export function fetchHistory(cursor?: number, signal?: AbortSignal) {
  const query = cursor ? `?cursor=${cursor}` : "";
  return apiFetch<{ data: HistoryItem[]; meta: { nextCursor: number | null } }>(
    `/api/chat/conversations${query}`,
    fresh(signal),
  );
}

export function fetchDetail(
  side: "customer",
  id: number,
  signal?: AbortSignal,
): Promise<Conversation>;
export function fetchDetail(
  side: "staff",
  id: number,
  signal?: AbortSignal,
): Promise<StaffConversation>;
export function fetchDetail(
  side: ChatSide,
  id: number,
  signal?: AbortSignal,
): Promise<Conversation | StaffConversation> {
  return apiFetch<{ data: Conversation | StaffConversation }>(
    `${base(side)}/conversations/${id}`,
    fresh(signal),
  ).then((r) => r.data);
}

export function fetchMessages(side: ChatSide, id: number, before?: number, signal?: AbortSignal) {
  const query = `?limit=${MESSAGES_PAGE}${before ? `&before=${before}` : ""}`;
  return apiFetch<MessagesPage>(
    `${base(side)}/conversations/${id}/messages${query}`,
    fresh(signal),
  );
}

export type SendInput = { text: string; clientMsgId: string };

export function sendMessage(side: ChatSide, id: number, input: SendInput) {
  return apiFetch<{ data: ChatMessage }>(`${base(side)}/conversations/${id}/messages`, {
    method: "POST",
    json: input,
  }).then((r) => r.data);
}

export function markRead(side: ChatSide, id: number, upToId: number) {
  return apiFetch<undefined>(`${base(side)}/conversations/${id}/read`, {
    method: "POST",
    json: { upToId },
  });
}

export function sendTyping(side: ChatSide, id: number) {
  return apiFetch<undefined>(`${base(side)}/conversations/${id}/typing`, {
    method: "POST",
    json: {},
  });
}

export function closeConversation(side: ChatSide, id: number) {
  return apiFetch<{ data: Conversation }>(`${base(side)}/conversations/${id}/close`, {
    method: "POST",
    json: {},
  }).then((r) => r.data);
}

export function fetchInbox(
  params: { status: "OPEN" | "CLOSED"; venueId: number | null; page: number },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ status: params.status, page: String(params.page) });
  if (params.venueId) query.set("venueId", String(params.venueId));
  return apiFetch<{ data: InboxItem[]; meta: InboxMeta }>(
    `/api/staff/inbox/conversations?${query.toString()}`,
    fresh(signal),
  );
}

export function fetchInboxUnread(signal?: AbortSignal) {
  return apiFetch<{ data: { conversations: number } }>(
    "/api/staff/inbox/unread",
    fresh(signal),
  ).then((r) => r.data.conversations);
}

export function fetchCustomerUnread(signal?: AbortSignal) {
  return apiFetch<{ data: UnreadData }>("/api/chat/unread", fresh(signal)).then((r) => r.data);
}

const DETAIL_OPTIONS = {
  // Tải lại mỗi 5 phút để `onDuty` theo đúng giờ máy chủ, không theo đồng hồ máy khách (TC-233)
  refetchInterval: 5 * 60_000,
  refetchOnWindowFocus: false,
  staleTime: 30_000,
};

/** Chi tiết cuộc phía khách. */
export function useCustomerDetail(id: number) {
  return useQuery({
    queryKey: chatKeys.detail("customer", id),
    queryFn: ({ signal }) => fetchDetail("customer", id, signal),
    ...DETAIL_OPTIONS,
  });
}

/** Chi tiết cuộc phía nhân viên (kèm khách, slug cụm). */
export function useStaffDetail(id: number) {
  return useQuery({
    queryKey: chatKeys.detail("staff", id),
    queryFn: ({ signal }) => fetchDetail("staff", id, signal),
    ...DETAIL_OPTIONS,
  });
}
