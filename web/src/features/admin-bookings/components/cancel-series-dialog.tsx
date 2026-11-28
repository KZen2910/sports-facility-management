"use client";

import { toast } from "@/lib/toast";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { formatDateString } from "@/lib/format";
import { useCancelSeries } from "../api";
import type { AdminBookingDetail } from "../types";
import { CancelReasonDialog } from "./cancel-reason-dialog";

// Huỷ phần còn lại của chuỗi (design 4.3, US-04): "Huỷ chuỗi định kỳ #12?", "Sẽ huỷ 6 buổi
// (24/11/2026 – 29/12/2026)" (số dự kiến lúc tải chi tiết); toast ghi số buổi THỰC SỰ bị huỷ từ API.

type Series = NonNullable<AdminBookingDetail["recurring"]>;

type Props = {
  series: Series | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

export function seriesSummary(series: Series): string {
  const range =
    series.cancellableFrom && series.cancellableTo
      ? ` (${formatDateString(series.cancellableFrom)} – ${formatDateString(series.cancellableTo)})`
      : "";
  return `Sẽ huỷ ${series.cancellableCount} buổi${range}`;
}

export function CancelSeriesDialog({ series, open, onOpenChange, onCloseAutoFocus }: Props) {
  const mutation = useCancelSeries();
  useAuthRedirect(mutation.error);
  return (
    <CancelReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title={series ? `Huỷ chuỗi định kỳ #${series.id}?` : "Huỷ chuỗi định kỳ?"}
      description={
        series ? (
          <>
            <p>{seriesSummary(series)}</p>
            <p>Buổi đã bắt đầu, đã nhận sân hoặc đã huỷ giữ nguyên.</p>
          </>
        ) : null
      }
      target="series"
      confirmLabel="Huỷ các buổi"
      pending={mutation.isPending}
      onCloseAutoFocus={onCloseAutoFocus}
      submit={(reason, { onSuccess, onError }) => {
        if (!series) return;
        mutation.mutate(
          { id: series.id, reason },
          {
            onSuccess: ({ data }) => {
              onSuccess();
              toast.success(`Đã huỷ ${data.cancelledCount} buổi của chuỗi #${data.recurringId}`);
            },
            onError,
          },
        );
      }}
    />
  );
}
