"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { EmailGroupKey } from "./email-groups";

// Tuỳ chọn nhận email của khách (account-tabs 9.2.1, 9.2.2).

export const NOTIFICATION_PREFS_KEY = ["me", "notification-prefs"] as const;

export type OptionalGroupKey = Exclude<EmailGroupKey, "venueChanges">;
/** Union phân biệt theo `required`: nhóm bắt buộc (khoá) luôn là venueChanges, nhóm tuỳ chọn thì không. */
export type NotificationGroup =
  | { key: OptionalGroupKey; enabled: boolean; required: false }
  | { key: "venueChanges"; enabled: boolean; required: true };
export type NotificationPrefs = { emailDeliveryEnabled: boolean; groups: NotificationGroup[] };

export function useNotificationPrefs() {
  return useQuery({
    queryKey: NOTIFICATION_PREFS_KEY,
    queryFn: async () => {
      const { data } = await apiFetch<{ data: NotificationPrefs }>(
        "/api/me/notification-preferences",
      );
      return data;
    },
  });
}

/** Trả bản `prefs` với công tắc `group` đổi thành `enabled` (hàm thuần, dùng cho cập nhật lạc quan). */
export const withGroupEnabled = (
  prefs: NotificationPrefs,
  group: EmailGroupKey,
  enabled: boolean,
): NotificationPrefs => ({
  ...prefs,
  groups: prefs.groups.map((g) => (g.key === group && !g.required ? { ...g, enabled } : g)),
});

type Variables = { group: OptionalGroupKey; enabled: boolean };

/**
 * PATCH một nhóm. Cập nhật lạc quan: công tắc đổi ngay; lỗi thì CHỈ trả công tắc đó về giá trị cũ (hai
 * công tắc đổi gần nhau không ghi đè nhau); thành công thì lấy giá trị máy chủ trả về cho nhóm đó.
 */
export function useUpdateNotificationPref() {
  const queryClient = useQueryClient();
  const patch = (group: OptionalGroupKey, enabled: boolean) =>
    queryClient.setQueryData<NotificationPrefs>(
      NOTIFICATION_PREFS_KEY,
      (old) => old && withGroupEnabled(old, group, enabled),
    );
  return useMutation<NotificationPrefs, unknown, Variables>({
    mutationFn: async (variables) => {
      const { data } = await apiFetch<{ data: NotificationPrefs }>(
        "/api/me/notification-preferences",
        { method: "PATCH", json: variables },
      );
      return data;
    },
    onMutate: async ({ group, enabled }) => {
      await queryClient.cancelQueries({ queryKey: NOTIFICATION_PREFS_KEY });
      patch(group, enabled);
    },
    onError: (_error, { group, enabled }) => patch(group, !enabled),
    onSuccess: (data, { group }) => {
      const saved = data.groups.find((g) => g.key === group);
      if (saved) patch(group, saved.enabled);
    },
  });
}
