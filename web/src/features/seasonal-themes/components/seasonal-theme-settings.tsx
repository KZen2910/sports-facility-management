"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { isApiError } from "@/lib/api";
import { formatMonthDay, overlapDays } from "@/lib/seasonal-theme";
import { useAdminSeasonalThemes } from "../api";
import { SETTINGS_LOAD_ERROR_TITLE, loadErrorMessage } from "../errors";
import type { AdminSeasonalTheme } from "../schema";
import { SeasonalThemeCard } from "./seasonal-theme-card";

// /admin/settings (design 4.3): h1 "Cài đặt", h2 "Chủ đề theo mùa". 4 trạng thái: skeleton, lỗi + "Thử
// lại", rỗng, có dữ liệu. 401 → /login?next=; 403 → refresh để AreaGate hiện "Không có quyền".

export const SETTINGS_TITLE = "Cài đặt";

/** Chủ đề thắng khi hai chủ đề cùng hiện: Luôn bật thắng Tự động, rồi số ưu tiên nhỏ hơn (BR-04). */
const wins = (a: AdminSeasonalTheme, b: AdminSeasonalTheme) =>
  (a.mode === "ON" ? 0 : 1) - (b.mode === "ON" ? 0 : 1) || a.priority - b.priority;

/** Cảnh báo chồng ngày giữa các chủ đề đã lưu (AC-04.2); vẫn cho lưu. */
export function overlapWarnings(themes: readonly AdminSeasonalTheme[]): string[] {
  const warnings: string[] = [];
  for (let i = 0; i < themes.length; i++) {
    for (let j = i + 1; j < themes.length; j++) {
      const overlap = overlapDays(themes[i], themes[j]);
      if (!overlap) continue;
      const [first, second] =
        wins(themes[i], themes[j]) <= 0 ? [themes[i], themes[j]] : [themes[j], themes[i]];
      const range = `${formatMonthDay(overlap.start)}–${formatMonthDay(overlap.end)}`;
      warnings.push(
        `${themes[i].name} và ${themes[j].name} trùng ngày ${range}, chỉ ${first.name} được hiện`,
      );
      void second;
    }
  }
  return warnings;
}

function SettingsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Đang tải cấu hình chủ đề"
      className="flex max-w-2xl flex-col gap-4"
    >
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-5 w-64" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

export function SeasonalThemeSettings() {
  const router = useRouter();
  const { data, error, isError, isPending, refetch, isFetching } = useAdminSeasonalThemes();
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isApiError(error) && error.code === "FORBIDDEN";
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const loading = isPending || authRedirect || (isFetching && !data);
  const warnings = data ? overlapWarnings(data) : [];

  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader title={SETTINGS_TITLE} />
      <section aria-labelledby="season-settings-title" className="flex flex-col gap-4">
        <h2 id="season-settings-title" className="type-h2">
          Chủ đề theo mùa
        </h2>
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
            {warnings.map((warning) => (
              <p
                key={warning}
                role="status"
                className="flex max-w-2xl items-start gap-2 rounded-md border bg-muted px-3 py-2 text-sm"
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {warning}
              </p>
            ))}
            {data.map((theme) => (
              <SeasonalThemeCard
                key={`${theme.id}:${theme.version}`}
                theme={theme}
                onReload={() => void refetch()}
              />
            ))}
          </>
        )}
      </section>
    </div>
  );
}
