"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import {
  parseAdminThemes,
  type AdminSeasonalTheme,
  type ThemeFormValues,
  toSaveBody,
} from "./schema";

// Dữ liệu của /admin/settings. Key ['admin', …]: startSession xoá khi người khác đăng nhập trên cùng
// trình duyệt. 401 / 403 do màn hình xử lý.

export const SEASON_THEMES_KEY = ["admin", "seasonal-themes"] as const;

type ListResponse = { data: { themes: unknown } };
type SaveResponse = { data: { theme: unknown } };

export function useAdminSeasonalThemes() {
  return useQuery({
    queryKey: SEASON_THEMES_KEY,
    queryFn: async ({ signal }) => {
      const body = await apiFetch<ListResponse>("/api/admin/seasonal-themes", {
        signal,
        cache: "no-store",
      });
      return parseAdminThemes(body.data.themes);
    },
    staleTime: 0,
  });
}

export type SaveThemeInput = {
  themeId: string;
  values: ThemeFormValues;
  version: number;
  calendar?: "LUNAR";
};

/** PUT một chủ đề; thành công thì thay phần tử trong cache bằng bản vừa lưu (version mới). */
export function useSaveSeasonalTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ themeId, values, version, calendar }: SaveThemeInput) => {
      const body = await apiFetch<SaveResponse>(
        `/api/admin/seasonal-themes/${encodeURIComponent(themeId)}`,
        { method: "PUT", json: toSaveBody(values, version, calendar) },
      );
      const [saved] = parseAdminThemes([body.data.theme]);
      if (!saved) throw new Error("Phản hồi không hợp lệ");
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<AdminSeasonalTheme[]>(SEASON_THEMES_KEY, (current) =>
        (current ?? []).map((theme) => (theme.id === saved.id ? saved : theme)),
      );
    },
  });
}
