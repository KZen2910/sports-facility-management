"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

// Phiên đăng nhập (account-tabs 9.2.3, 9.2.4, US-07). API đang được làm song song: kiểu và đường dẫn
// theo hợp đồng trong design.md mục 9; cần đối chiếu lại khi API xong (xem báo cáo FE).

export const SESSIONS_KEY = ["me", "sessions"] as const;

export type SessionItem = {
  /** `publicId` (22 ký tự), KHÔNG phải sid. */
  id: string;
  current: boolean;
  browser: string | null;
  os: string | null;
  ipPrefix: string | null;
  createdAt: string;
  lastSeenAt: string;
  activeNow: boolean;
};

export type SessionsResult = {
  /** Tài khoản demo: máy chủ chỉ trả phiên hiện tại. */
  restricted: boolean;
  items: SessionItem[];
};

export function useSessions() {
  return useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: async () => {
      const { data } = await apiFetch<{ data: SessionsResult }>("/api/me/sessions");
      return data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

/** Bỏ một dòng khỏi cache danh sách (hàm thuần). */
export const withoutSession = (result: SessionsResult, id: string): SessionsResult => ({
  ...result,
  items: result.items.filter((item) => item.id !== id),
});

/** Chỉ giữ phiên hiện tại (hàm thuần, sau khi thu hồi mọi phiên khác). */
export const onlyCurrent = (result: SessionsResult): SessionsResult => ({
  ...result,
  items: result.items.filter((item) => item.current),
});

/** DELETE /api/me/sessions/:id → 204 (idempotent). Thành công → bỏ dòng khỏi cache. */
export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<undefined>(`/api/me/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_data, id) =>
      queryClient.setQueryData<SessionsResult>(
        SESSIONS_KEY,
        (old) => old && withoutSession(old, id),
      ),
  });
}

/** DELETE /api/me/sessions → 200 { revoked }. Token MCP giữ nguyên [Q20b]. */
export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await apiFetch<{ data: { revoked: number } }>("/api/me/sessions", {
        method: "DELETE",
      });
      return data.revoked;
    },
    onSuccess: () =>
      queryClient.setQueryData<SessionsResult>(SESSIONS_KEY, (old) => old && onlyCurrent(old)),
  });
}
