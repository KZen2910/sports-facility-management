"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import { withProfileDefaults, type CurrentUser } from "@/features/auth/types";
import { apiFetch } from "@/lib/api";
import type { ChangePasswordInput, ProfileInput } from "@/lib/validation/account";

// Gọi API hồ sơ (design my-account 2.4, 2.5, 4.2).

/**
 * PATCH /api/me thay cả họ tên, số điện thoại [TL-8], ngày sinh và giới tính (null = xoá): phone undefined (ô trống) bị JSON bỏ → API
 * xoá số. Thành công → ghi người dùng mới vào ["me"] để tên trên header đổi ngay (AC-04.2).
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProfileInput) => {
      const { data } = await apiFetch<{ data: CurrentUser }>("/api/me", {
        method: "PATCH",
        json: input,
      });
      return withProfileDefaults(data);
    },
    onSuccess: (user) => queryClient.setQueryData(ME_QUERY_KEY, user),
  });
}

/** POST /api/me/password → 204, API đặt cookie mới (tv + 1) cho phiên hiện tại; không đổi cache. */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      apiFetch<undefined>("/api/me/password", { method: "POST", json: input }),
  });
}
