"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import { isCurrentUser, withProfileDefaults, type CurrentUser } from "@/features/auth/types";
import type { UploadOptions } from "@/features/venues/hooks/use-image-upload";
import { apiFetch } from "@/lib/api";
import type { ProfileImageKind } from "@/lib/error-messages";

// Ảnh đại diện / ảnh bìa (account-tabs 2.3 – 2.5, 4.2). Tải ảnh dùng hàng đợi XHR chung
// (use-image-upload); đây là phần còn lại: trạng thái chức năng và gỡ ảnh.

export const PROFILE_MEDIA_STATUS_KEY = ["me", "media-status"] as const;

export type ProfileMediaStatus = {
  uploadEnabled: boolean;
  reason: "DISABLED" | "DEMO_READONLY" | null;
  /** Tài khoản demo chỉ xem: luôn đúng với demo, kể cả khi Cloudinary tắt (reason khi đó là DISABLED). */
  readonly: boolean;
  coverAllowed: boolean;
  limits: {
    maxBytes: number;
    maxSide: number;
    accept: string[];
    avatar: { minWidth: number; minHeight: number };
    cover: { minWidth: number; minHeight: number };
  };
};

export const profileImageEndpoint = (kind: ProfileImageKind): string => `/api/me/media/${kind}`;

/** Tuỳ chọn hàng đợi tải ảnh theo loại: 200 + PublicUser. Hằng số (tham chiếu ổn định cho hook). */
export const PROFILE_UPLOAD_OPTIONS: Record<ProfileImageKind, UploadOptions<CurrentUser>> = {
  avatar: profileUploadOptions("avatar"),
  cover: profileUploadOptions("cover"),
};

function profileUploadOptions(kind: ProfileImageKind): UploadOptions<CurrentUser> {
  return {
    endpoint: profileImageEndpoint(kind),
    successStatus: 200,
    parse: (data) => (isCurrentUser(data) ? withProfileDefaults(data) : null),
  };
}

/** GET /api/me/media/status: chức năng tải ảnh dùng được không, và khách có được đặt ảnh bìa không. */
export function useProfileMediaStatus() {
  return useQuery({
    queryKey: PROFILE_MEDIA_STATUS_KEY,
    queryFn: async () => {
      const { data } = await apiFetch<{ data: ProfileMediaStatus }>("/api/me/media/status");
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

/** DELETE /api/me/media/{avatar|cover} → PublicUser mới (idempotent); ghi vào ["me"] để header đổi ngay. */
export function useRemoveProfileImage(kind: ProfileImageKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await apiFetch<{ data: CurrentUser }>(profileImageEndpoint(kind), {
        method: "DELETE",
      });
      return withProfileDefaults(data);
    },
    onSuccess: (user) => queryClient.setQueryData(ME_QUERY_KEY, user),
  });
}
