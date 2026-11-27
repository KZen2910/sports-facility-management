"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TOUCH_TARGET } from "@/lib/touch";
import { MY_BOOKINGS_KEY, useCancelRecurring, useMyRecurring } from "../api";
import { SERIES_LOAD_ERROR_MESSAGE, seriesCancelOutcome } from "../errors";
import { seriesCancelSummary } from "../recurring";
import { useAuthRedirect } from "../use-auth-redirect";

// Hộp "Huỷ cả chuỗi" (design recurring-booking 4.5, AC-04.1, AC-04.5). Mở hộp mới tải chuỗi để biết
// buổi nào huỷ / giữ. Chống bấm 2 lần như hộp huỷ đơn: cờ useRef đặt đồng bộ trước khi gọi mutate +
// ConfirmDialog khoá nút, không cho đóng khi đang gửi. Máy chủ vẫn chỉ huỷ mỗi buổi một lần.

type Props = {
  /** Chuỗi đang hỏi; giữ nguyên khi đóng để nội dung không biến mất trong lúc hộp mờ dần. */
  recurringId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sau khi máy chủ trả lời và hộp đóng, focus về đây (nút đã mở hộp có thể đã biến mất). */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Nút đã mở hộp: "Giữ lại" / Esc trả focus về đây. */
  openerRef?: RefObject<HTMLElement | null>;
};

export function CancelSeriesDialog({
  recurringId,
  open,
  onOpenChange,
  returnFocusRef,
  openerRef,
}: Props) {
  const queryClient = useQueryClient();
  const series = useMyRecurring(recurringId, open);
  const mutation = useCancelRecurring();
  const [error, setError] = useState<string | null>(null);
  const lockRef = useRef(false);
  const focusAfterClose = useRef(false);

  // 401 → /login?next=<trang đang mở> (hộp giữ nguyên, trang sắp chuyển)
  useAuthRedirect(series.error ?? mutation.error);

  const pending = mutation.isPending;
  useEffect(() => {
    if (!pending) lockRef.current = false;
  }, [pending]);

  // Chuỗi không còn (404) khi mở hộp: đóng, báo, tải lại danh sách như khi huỷ
  const loadError = open && series.isError && !series.isFetching ? series.error : null;
  useEffect(() => {
    if (loadError === null) return;
    const outcome = seriesCancelOutcome(loadError);
    if (outcome.kind !== "toast") return;
    focusAfterClose.current = true;
    onOpenChange(false);
    toast.error(outcome.message);
    if (outcome.refetch) void queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY });
  }, [loadError, onOpenChange, queryClient]);

  const close = (afterResponse: boolean) => {
    focusAfterClose.current = afterResponse;
    setError(null);
    onOpenChange(false);
  };

  // Lần tải mới thất bại thì không dùng dữ liệu cũ trong cache để xác nhận
  const view = series.data && !series.isFetching && !series.isError ? series.data : null;
  const summary = view ? seriesCancelSummary(view.data, Date.parse(view.meta.serverTime)) : null;

  const confirm = () => {
    if (recurringId === null || !summary || summary.cancelCount === 0 || lockRef.current) return;
    lockRef.current = true;
    setError(null);
    mutation.mutate(recurringId, {
      onSuccess: ({ data, meta }) => {
        close(true);
        toast.success(`Đã huỷ ${meta.cancelledCount} buổi của chuỗi #${data.id}`);
      },
      onError: (err) => {
        const outcome = seriesCancelOutcome(err);
        if (outcome.kind === "login") return; // useAuthRedirect chuyển trang
        if (outcome.kind === "inline") {
          setError(outcome.message);
          return;
        }
        close(true);
        toast.error(outcome.message);
        if (outcome.refetch) void queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY });
      },
    });
  };

  let description: React.ReactNode;
  if (summary) {
    description = <p>{summary.description}</p>;
  } else if (loadError !== null) {
    description = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{SERIES_LOAD_ERROR_MESSAGE}</p>
        <Button
          type="button"
          variant="outline"
          className={TOUCH_TARGET}
          onClick={() => void series.refetch()}
        >
          <RotateCcw aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  } else {
    description = (
      <div role="status" aria-label="Đang tải thông tin chuỗi" className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    );
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close(false))}
      title={`Huỷ chuỗi định kỳ #${recurringId ?? ""}?`}
      description={description}
      confirmLabel={pending ? "Đang huỷ…" : "Huỷ chuỗi"}
      cancelLabel="Giữ lại"
      destructive
      pending={pending}
      loading={!summary || summary.cancelCount === 0}
      onConfirm={confirm}
      onCloseAutoFocus={(event) => {
        const target = focusAfterClose.current ? returnFocusRef?.current : openerRef?.current;
        focusAfterClose.current = false;
        if (target?.isConnected) {
          event.preventDefault();
          target.focus();
        }
      }}
    >
      {error && <FormAlert message={error} />}
    </ConfirmDialog>
  );
}
