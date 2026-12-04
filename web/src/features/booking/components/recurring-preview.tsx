"use client";

import type { ReactNode } from "react";
import {
  CircleAlert,
  CircleCheck,
  CircleX,
  MousePointerClick,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { SectionError } from "@/components/feedback/section-error";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatPricePerHour,
  formatSessionDates,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { PREVIEW_RETRY_MESSAGE, isRetryableError, recurringErrorMessage } from "../errors";
import type { PriceState } from "../price-state";
import type { RecurringPreview as Preview, SessionAvailability } from "../types";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// Thẻ "Các buổi" (design recurring-booking 4.2), thay thẻ Chi phí ở chế độ định kỳ. Giá và tình
// trạng lấy từ máy chủ. Tình trạng luôn có chữ + icon, không chỉ dựa vào màu. Desktop: nút xác nhận
// và khối báo lỗi nằm cuối thẻ (children); danh sách cuộn trong thẻ để nút luôn trong tầm nhìn.

const AVAILABILITY: Record<
  SessionAvailability,
  { label: string; icon: LucideIcon; text: string; row: string }
> = {
  AVAILABLE: { label: "Trống", icon: CircleCheck, text: "text-turf-strong", row: "bg-background" },
  BOOKED: {
    label: "Đã có người đặt",
    icon: CircleX,
    text: "text-red-800 dark:text-red-200",
    row: "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950",
  },
  MINE: {
    label: "Bạn đã có đơn giờ này",
    icon: CircleAlert,
    text: "text-amber-900 dark:text-amber-100",
    row: "border-amber-200 bg-amber-50 dark:border-amber-700 dark:bg-amber-950",
  },
};

type Props = {
  state: PriceState<Preview>;
  weeks: number;
  /** Tổng trước khi giá đổi (PRICE_CHANGED): hiện gạch ngang cạnh tổng mới. */
  oldTotal: string | null;
  children?: ReactNode;
};

function Separator() {
  return <div aria-hidden="true" className="h-px w-full bg-border" />;
}

function Ready({
  preview,
  stale,
  oldTotal,
}: {
  preview: Preview;
  stale: boolean;
  oldTotal: string | null;
}) {
  const { conflictDates } = preview;
  return (
    <div
      className={cn("flex flex-col gap-3 transition-opacity", stale && "opacity-60")}
      aria-busy={stale}
    >
      {conflictDates.length > 0 && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {conflictDates.length} buổi bị trùng: {formatSessionDates(conflictDates)}. Hãy đổi giờ,
          sân, ngày bắt đầu hoặc số tuần
        </p>
      )}

      {/* Vùng cuộn ở desktop phải nhận được focus để cuộn bằng bàn phím */}
      <div
        role="group"
        aria-label="Danh sách các buổi"
        tabIndex={0}
        className="rounded-lg focus-ring lg:max-h-[45vh] lg:overflow-y-auto"
      >
        <ol className="flex flex-col gap-2">
          {preview.sessions.map((session) => {
            const meta = AVAILABILITY[session.availability];
            const Icon = meta.icon;
            return (
              <li
                key={session.index}
                className={cn(
                  "flex flex-col gap-1 rounded-lg border px-3 py-2 text-sm",
                  "md:flex-row md:items-center md:justify-between md:gap-3",
                  "lg:flex-col lg:items-start lg:justify-start lg:gap-1",
                  meta.row,
                )}
              >
                <p>
                  <span className="font-semibold">Buổi {session.index}</span> ·{" "}
                  {formatWeekdayDate(session.date)} ·{" "}
                  {formatTimeRange(session.startAt, session.endAt)} · {formatVnd(session.price)}
                </p>
                <p className={cn("flex shrink-0 items-center gap-1.5 font-medium", meta.text)}>
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {meta.label}
                </p>
              </li>
            );
          })}
        </ol>
      </div>

      <Separator />
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-medium">Giá mỗi buổi</p>
        <ul className="flex flex-col gap-1">
          {preview.breakdown.map((item) => (
            <li key={`${item.start}-${item.end}`} className="flex justify-between gap-2">
              <span className="text-muted-foreground">
                {item.start} – {item.end} · {formatPricePerHour(item.pricePerHour)}
              </span>
              <span className="shrink-0 font-semibold">{formatVnd(item.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
      <Separator />
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-base leading-6 font-semibold">Tổng {preview.weeks} buổi</span>
          <span className="flex items-baseline gap-2">
            {oldTotal !== null && oldTotal !== preview.totalPrice && (
              <s className="text-sm text-muted-foreground">
                <span className="sr-only">Tổng cũ </span>
                {formatVnd(oldTotal)}
              </s>
            )}
            <span className="text-xl leading-7 font-bold" aria-live="polite">
              {formatVnd(preview.totalPrice)}
            </span>
          </span>
        </div>
        <p className="text-sm text-muted-foreground">Thanh toán tại sân, theo từng buổi</p>
      </div>
    </div>
  );
}

function Body({ state, weeks, oldTotal }: Omit<Props, "children">) {
  switch (state.kind) {
    case "no-court":
    case "no-start":
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MousePointerClick className="size-4 shrink-0" aria-hidden="true" />
          {state.kind === "no-court" ? "Chọn sân con" : "Chọn giờ bắt đầu để xem các buổi"}
        </p>
      );
    case "loading":
      return (
        <div role="status" aria-label="Đang tải các buổi" className="flex flex-col gap-2">
          {Array.from({ length: weeks }, (_, i) => (
            <Skeleton key={i} data-testid="session-skeleton" className="h-14 w-full" />
          ))}
        </div>
      );
    case "error":
      return isRetryableError(state.error) ? (
        <SectionError title={PREVIEW_RETRY_MESSAGE} onRetry={state.onRetry} />
      ) : (
        <p role="alert" className="flex items-start gap-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          {recurringErrorMessage(state.error)}
        </p>
      );
    case "ready":
      return <Ready preview={state.quote} stale={state.stale} oldTotal={oldTotal} />;
  }
}

export function RecurringPreview({ children, ...props }: Props) {
  return (
    <section
      {...tourAttr("booking-recurring-preview")}
      aria-labelledby="recurring-preview-title"
      className="flex flex-col gap-3 rounded-xl border bg-background p-4 lg:p-5"
    >
      <div className="flex items-center gap-2">
        <h2 id="recurring-preview-title" className="text-base leading-6 font-semibold">
          Các buổi
        </h2>
        {props.oldTotal !== null && <Badge variant="secondary">Giá mới</Badge>}
      </div>
      <Body {...props} />
      {children}
    </section>
  );
}
