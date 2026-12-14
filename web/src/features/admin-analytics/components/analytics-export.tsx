"use client";

import { useId } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAuthError } from "@/features/my-bookings/errors";
import {
  EXPORT_BUTTON_LABEL,
  EXPORT_DONE_MESSAGE,
  EXPORT_LIVE_RUNNING,
  EXPORT_RUNNING_LABEL,
} from "@/features/excel-export/export-button";
import { exportErrorMessage } from "@/features/excel-export/errors";
import { useExcelExport } from "@/features/excel-export/use-excel-export";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { analyticsQuery } from "../search-params";
import type { AnalyticsParams } from "../types";

// Nút "Xuất Excel" của /admin/analytics (design 4.3, AC-06.1, FE-9). Dùng lại useExcelExport của
// excel-export (chống bấm đôi, huỷ khi rời trang, timeout, 401 / 403) với URL của A6 và các tham số đang
// xem. Lỗi 429 / 503 / EXPORT_IN_PROGRESS dùng chung bảng câu của excel-export.

export const ANALYTICS_EXPORT_PATH = "/api/admin/analytics/export";

export const analyticsExportUrl = (params: AnalyticsParams): string =>
  `${ANALYTICS_EXPORT_PATH}?${analyticsQuery(params)}`;

export function AnalyticsExportButton({ params }: { params: AnalyticsParams }) {
  const exporter = useExcelExport();
  const liveId = useId();
  const { status, running } = exporter;

  const run = async () => {
    const result = await exporter.start(
      { from: params.from, to: params.to },
      {
        url: analyticsExportUrl(params),
        fallbackName: `thong-ke_${params.venueId ?? "tat-ca"}_${params.from}_${params.to}.xlsx`,
      },
    );
    if (result.kind === "done") {
      toast.success(EXPORT_DONE_MESSAGE);
    } else if (result.kind === "error" && !isAuthError(result.error)) {
      toast.error(exportErrorMessage(result.error), {
        action: { label: "Thử lại", onClick: () => void run() },
      });
    }
  };

  const live =
    status === "running" ? EXPORT_LIVE_RUNNING : status === "done" ? EXPORT_DONE_MESSAGE : "";

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={cn(TOUCH_TARGET, "w-fit")}
        disabled={running}
        aria-busy={running}
        onClick={() => void run()}
      >
        {running ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <FileSpreadsheet aria-hidden="true" />
        )}
        {running ? EXPORT_RUNNING_LABEL : EXPORT_BUTTON_LABEL}
      </Button>
      <p id={liveId} className="sr-only" aria-live="polite">
        {live}
      </p>
    </>
  );
}
