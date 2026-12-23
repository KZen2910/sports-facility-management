import { apiFetch } from "@/lib/api";
import type { MarkAllReadResult, MarkReadResult, NotificationsPage } from "./types";

// Gọi API thông báo (design 2.1..2.4). Mọi response là { data }; cache: "no-store" vì dữ liệu riêng tư.

const fresh = (signal?: AbortSignal) => ({ signal, cache: "no-store" as const });

export const NOTIFICATIONS_PAGE_SIZE = 20;

export async function fetchUnreadCount(signal?: AbortSignal): Promise<number> {
  const { data } = await apiFetch<{ data: { count: number } }>(
    "/api/notifications/unread-count",
    fresh(signal),
  );
  return data.count;
}

export async function fetchNotifications(
  { cursor }: { cursor?: number },
  signal?: AbortSignal,
): Promise<NotificationsPage> {
  const query = new URLSearchParams({ limit: String(NOTIFICATIONS_PAGE_SIZE) });
  if (cursor !== undefined) query.set("cursor", String(cursor));
  const { data } = await apiFetch<{ data: NotificationsPage }>(
    `/api/notifications?${query.toString()}`,
    fresh(signal),
  );
  return data;
}

export async function markRead(id: number): Promise<MarkReadResult> {
  const { data } = await apiFetch<{ data: MarkReadResult }>(`/api/notifications/${id}/read`, {
    method: "PATCH",
  });
  return data;
}

export async function markAllRead(upToId?: number): Promise<MarkAllReadResult> {
  const { data } = await apiFetch<{ data: MarkAllReadResult }>("/api/notifications/read-all", {
    method: "POST",
    json: upToId === undefined ? {} : { upToId },
  });
  return data;
}
