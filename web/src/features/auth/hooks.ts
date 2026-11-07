"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, isApiError } from "@/lib/api";
import type { LoginInput, RegisterInput } from "@/lib/validation/auth";
import type { CurrentUser } from "./types";

// Gọi API xác thực từ trình duyệt (qua Next rewrites, cookie httpOnly đi kèm tự động).

export const ME_QUERY_KEY = ["me"] as const;

type DataResponse<T> = { data: T };

/** Người đang đăng nhập; null khi chưa đăng nhập hoặc phiên đã hết (401). */
export async function fetchMe(): Promise<CurrentUser | null> {
  try {
    const { data } = await apiFetch<DataResponse<CurrentUser>>("/api/auth/me");
    return data;
  } catch (error) {
    if (isApiError(error) && error.status === 401) return null;
    throw error;
  }
}

export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const { data } = await apiFetch<DataResponse<CurrentUser>>("/api/auth/login", {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: (user) => queryClient.setQueryData(ME_QUERY_KEY, user),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    // phone undefined (không nhập) bị JSON.stringify bỏ đi, API lưu null.
    mutationFn: async (input: RegisterInput) => {
      const { data } = await apiFetch<DataResponse<CurrentUser>>("/api/auth/register", {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: (user) => queryClient.setQueryData(ME_QUERY_KEY, user),
  });
}

/**
 * Đăng xuất luôn coi là thành công, kể cả lỗi mạng hoặc phiên đã hết (AC-03.3):
 * xoá toàn bộ cache rồi tải lại hẳn trang /login để không còn dữ liệu cũ trong bộ nhớ (AC-03.2).
 */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await apiFetch<undefined>("/api/auth/logout", { method: "POST" });
      } catch {
        // Bỏ qua: phía trình duyệt vẫn đăng xuất
      }
    },
    onSettled: () => {
      queryClient.clear();
      // Cố ý tải lại hẳn trang (không dùng router.push) để xoá cả Router Cache của Next.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    },
  });
}
