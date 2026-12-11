"use client";

import { SEASON_CATALOG_WEB } from "@/lib/seasonal-theme";
import { stopPreview, useSeasonAttrs } from "./season-runtime";

/**
 * Thanh cố định "Đang xem trước chủ đề Noel · Tắt xem trước" (AC-03.1). Chỉ hiện khi <html> có
 * data-season-preview; server render null nên không lệch hydration. Nằm trên BottomNav (z-40), dưới
 * toast.
 */
export function SeasonPreviewBar() {
  const { preview, season } = useSeasonAttrs();
  if (!preview || !season) return null;
  const name = SEASON_CATALOG_WEB.find((entry) => entry.id === season)?.name ?? season;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-16 z-[45] flex justify-center px-4 lg:bottom-4"
    >
      <p className="flex max-w-full items-center gap-3 rounded-full border bg-card px-4 py-2 text-sm text-card-foreground shadow-md">
        <span>Đang xem trước chủ đề {name}</span>
        <button
          type="button"
          onClick={stopPreview}
          className="min-h-9 shrink-0 rounded-md px-2 font-medium text-primary underline underline-offset-4 focus-ring"
        >
          Tắt xem trước
        </button>
      </p>
    </div>
  );
}
