"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { onSavedElsewhere } from "@/components/theme/season-runtime";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { isApiError } from "@/lib/api";
import {
  compareSeasonPriority,
  formatMonthDay,
  isLunarConfig,
  overlapDays,
} from "@/lib/seasonal-theme";
import { currentOrNextTet } from "@/lib/tet-calendar";
import { SEASON_THEMES_KEY, useAdminSeasonalThemes } from "../api";
import { SETTINGS_LOAD_ERROR_TITLE, loadErrorMessage } from "../errors";
import type { AdminSeasonalTheme } from "../schema";
import { statusChipOf } from "../calendar";
import { RestoreAllDefaults } from "./restore-all-defaults";
import { SeasonCalendar } from "./season-calendar";
import { SeasonalThemeCard } from "./seasonal-theme-card";

// /admin/settings (design 4.3): h1 "Cài đặt", h2 "Chủ đề theo mùa". 4 trạng thái: skeleton, lỗi + "Thử
// lại", rỗng, có dữ liệu. 401 → /login?next=; 403 → refresh để AreaGate hiện "Không có quyền".

export const SETTINGS_TITLE = "Cài đặt";

/** Cảnh báo chồng ngày giữa các chủ đề đã lưu (AC-04.2); vẫn cho lưu. */
export function overlapWarnings(
  themes: readonly AdminSeasonalTheme[],
  now: Date = new Date(),
): string[] {
  const warnings: string[] = [];
  for (let i = 0; i < themes.length; i++) {
    for (let j = i + 1; j < themes.length; j++) {
      const overlap = overlapDays(themes[i], themes[j], now);
      if (!overlap) continue;
      const winner = compareSeasonPriority(themes[i], themes[j]) <= 0 ? themes[i] : themes[j];
      const loser = winner === themes[i] ? themes[j] : themes[i];
      // Chỉ khi chủ đề âm lịch đang "Tự động" thì khoảng chung nằm trong Tết sắp tới và có năm (AC-01.5);
      // "Luôn bật" thì khoảng chung chính là khoảng của chủ đề kia, lặp hằng năm nên không ghi năm.
      const lunar = isLunarConfig(themes[i]) || isLunarConfig(themes[j]);
      const lunarAuto = [themes[i], themes[j]].some((t) => isLunarConfig(t) && t.mode === "AUTO");
      const year = lunarAuto ? currentOrNextTet(now)?.year : undefined;
      const range = `${formatMonthDay(overlap.start)}–${formatMonthDay(overlap.end)}${year ? `/${year}` : ""}`;
      // Noel đứng trước, Tết (thắng) đứng sau trong câu; chủ đề cố định giữ thứ tự cũ
      const [left, right] = lunar ? [loser, winner] : [themes[i], themes[j]];
      warnings.push(
        `${left.name} và ${right.name} trùng ngày ${range}, chỉ ${winner.name} được hiện`,
      );
    }
  }
  return warnings;
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-label="Đang tải cấu hình chủ đề" className="flex flex-col gap-4">
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-96 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function SeasonalThemeSettings() {
  const router = useRouter();
  const { data, error, isError, isPending, refetch, isFetching } = useAdminSeasonalThemes();
  const queryClient = useQueryClient();
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isApiError(error) && error.code === "FORBIDDEN";
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  // Tab khác của cùng trình duyệt vừa lưu: làm mới danh sách để form (khoá theo version) không lưu bằng version cũ
  useEffect(
    () =>
      onSavedElsewhere(() => void queryClient.invalidateQueries({ queryKey: SEASON_THEMES_KEY })),
    [queryClient],
  );

  // Thẻ nào đang có thay đổi chưa lưu; epoch tăng sau "Khôi phục mặc định tất cả" để mọi form dựng lại
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const [epoch, setEpoch] = useState(0);
  const onDirtyChange = useCallback((id: string, isDirty: boolean) => {
    setDirty((current) => {
      if (current.has(id) === isDirty) return current;
      const next = new Set(current);
      if (isDirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const loading = isPending || authRedirect || (isFetching && !data);
  const now = new Date();
  const warnings = data ? overlapWarnings(data, now) : [];

  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader title={SETTINGS_TITLE} />
      <section aria-labelledby="season-settings-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <h2 id="season-settings-title" className="type-h2">
            Chủ đề theo mùa
          </h2>
          {data && data.length > 0 && (
            <RestoreAllDefaults
              themes={data}
              dirtyNames={data.filter((t) => dirty.has(t.id)).map((t) => t.name)}
              onDone={() => {
                setEpoch((n) => n + 1);
                void refetch();
              }}
            />
          )}
        </div>
        {loading ? (
          <SettingsSkeleton />
        ) : !data ? (
          <SectionError
            title={SETTINGS_LOAD_ERROR_TITLE}
            message={loadErrorMessage(error)}
            onRetry={() => void refetch()}
          />
        ) : data.length === 0 ? (
          <EmptyState
            title="Chưa có chủ đề nào"
            description="Chủ đề theo mùa sẽ hiện ở đây khi được thêm vào hệ thống."
          />
        ) : (
          <>
            <SeasonCalendar themes={data} now={now} />
            {warnings.length > 0 && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-amber-600/40 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <p className="font-medium">Có chủ đề trùng ngày, vẫn lưu được</p>
                  <ul className="flex flex-col gap-1">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {data.map((theme) => (
                <SeasonalThemeCard
                  key={`${theme.id}:${theme.version}:${epoch}`}
                  theme={theme}
                  chip={statusChipOf(theme, data, now)}
                  onReload={() => void refetch()}
                  onDirtyChange={onDirtyChange}
                />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
