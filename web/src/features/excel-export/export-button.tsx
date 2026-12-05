"use client";

import { useId } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { tourAttr } from "@/features/guided-tours/tour-attr";
import { isAuthError } from "@/features/my-bookings/errors";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/format";
import { toast } from "@/lib/toast";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { ExportFilters } from "./download";
import { exportErrorMessage } from "./errors";
import type { useExcelExport } from "./use-excel-export";

// Nút "Xuất Excel" của /admin/bookings (design excel-export 4.2, AC-01.x). `filters` = bộ lọc đang áp
// dụng của danh sách (khoảng ngày lấy từ meta của danh sách); null = chưa có dữ liệu để xuất → nút
// khoá. `blockedHint` = lý do khoá do lọc theo mã đơn / chuỗi / khách (không có khoảng ngày để xuất).
// Trạng thái: rảnh / "Đang tạo file…" (khoá, aria-busy) / xong (toast + dòng "Đã tải file Excel lúc
// HH:mm") / lỗi (toast theo mã + "Thử lại"). Vùng aria-live luôn có sẵn trong DOM.

export const EXPORT_BUTTON_LABEL = "Xuất Excel";
export const EXPORT_RUNNING_LABEL = "Đang tạo file…";
export const EXPORT_DONE_MESSAGE = "Đã tải file Excel";
export const EXPORT_BLOCKED_HINT = "Bỏ lọc theo mã đơn / chuỗi để xuất Excel";
export const EXPORT_LIVE_RUNNING = "Đang tạo file Excel";

type Props = {
  /** Một instance `useExcelExport` do trang giữ: đổi bố cục (nút render ở nơi khác) không huỷ việc xuất. */
  exporter: ReturnType<typeof useExcelExport>;
  filters: ExportFilters | null;
  blockedHint?: string | null;
  className?: string;
};

export function ExportButton({ exporter, filters, blockedHint = null, className }: Props) {
  const hintId = useId();
  const { status, running, doneAt } = exporter;
  const locked = filters === null;

  const run = async (current: ExportFilters) => {
    const result = await exporter.start(current);
    if (result.kind === "done") {
      toast.success(EXPORT_DONE_MESSAGE);
    } else if (result.kind === "error" && !isAuthError(result.error)) {
      toast.error(exportErrorMessage(result.error), {
        action: { label: "Thử lại", onClick: () => void run(current) },
      });
    }
  };

  const live =
    status === "running" ? EXPORT_LIVE_RUNNING : status === "done" ? EXPORT_DONE_MESSAGE : "";

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Button
        type="button"
        variant="outline"
        className={cn(TOUCH_TARGET, "w-fit")}
        disabled={locked || running}
        aria-busy={running}
        aria-describedby={blockedHint ? hintId : undefined}
        onClick={() => {
          if (filters) void run(filters);
        }}
        {...tourAttr("bookings-export")}
      >
        {running ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <FileSpreadsheet aria-hidden="true" />
        )}
        {running ? EXPORT_RUNNING_LABEL : EXPORT_BUTTON_LABEL}
      </Button>
      {blockedHint && (
        <p id={hintId} className="max-w-60 text-xs text-muted-foreground">
          {blockedHint}
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      {status === "done" && doneAt && (
        <p className="text-xs text-muted-foreground" {...tourAttr("bookings-export-done")}>
          {EXPORT_DONE_MESSAGE} lúc {formatTime(doneAt)}
        </p>
      )}
    </div>
  );
}
