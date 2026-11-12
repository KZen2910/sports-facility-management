"use client";

import type { ReactNode } from "react";
import { MousePointerClick, RotateCcw, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatDuration,
  formatPricePerHour,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
} from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { QUOTE_RETRY_MESSAGE, bookingErrorMessage, isRetryableError } from "../errors";
import type { Quote } from "../types";

// Thẻ "Chi phí" (design booking 4.5, Figma price-summary): giá luôn lấy từ máy chủ (BR-07). Lỗi báo
// giá chia 2 nhóm [Q-QA-08]: mạng / 5xx / 429 → "Không lấy được giá…" + "Thử lại"; lỗi nghiệp vụ →
// câu theo mã lỗi, không có "Thử lại". Desktop: nút xác nhận và khối báo lỗi nằm cuối thẻ (children).

export type PriceState =
  | { kind: "no-court" }
  | { kind: "no-start" }
  | { kind: "loading" }
  | { kind: "error"; error: unknown; onRetry: () => void }
  | { kind: "ready"; quote: Quote; stale: boolean };

type Props = {
  state: PriceState;
  date: string;
  courtLabel: string | null;
  /** Tổng trước khi giá đổi (PRICE_CHANGED): hiện gạch ngang cạnh tổng mới. */
  oldTotal: string | null;
  children?: ReactNode;
};

function Separator() {
  return <div aria-hidden="true" className="h-px w-full bg-border" />;
}

function Body({ state, date, courtLabel, oldTotal }: Omit<Props, "children">) {
  switch (state.kind) {
    case "no-court":
    case "no-start":
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MousePointerClick className="size-4 shrink-0" aria-hidden="true" />
          {state.kind === "no-court" ? "Chọn sân con" : "Chọn giờ bắt đầu"}
        </p>
      );
    case "loading":
      return (
        <div role="status" aria-label="Đang lấy giá" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-7 w-full" />
        </div>
      );
    case "error": {
      const retry = isRetryableError(state.error);
      return (
        <div role="alert" className="flex flex-col items-start gap-3 text-sm">
          <p className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            {retry ? QUOTE_RETRY_MESSAGE : bookingErrorMessage(state.error)}
          </p>
          {retry && (
            <Button variant="outline" className={TOUCH_TARGET} onClick={state.onRetry}>
              <RotateCcw aria-hidden="true" />
              Thử lại
            </Button>
          )}
        </div>
      );
    }
    case "ready": {
      const { quote } = state;
      return (
        <div className="flex flex-col gap-3" aria-busy={state.stale}>
          <div className="flex flex-col gap-0.5 text-sm">
            <p className="font-medium">
              {formatTimeRange(quote.startAt, quote.endAt)}, {formatWeekdayDate(date)}
            </p>
            <p className="text-muted-foreground">
              {courtLabel} · {formatDuration(quote.durationMinutes)}
            </p>
          </div>
          <Separator />
          <ul className="flex flex-col gap-2 text-sm">
            {quote.breakdown.map((item) => (
              <li key={`${item.start}-${item.end}`} className="flex justify-between gap-3">
                <span className="text-muted-foreground">
                  {item.start} – {item.end} · {formatPricePerHour(item.pricePerHour)}
                </span>
                <span className="shrink-0 font-semibold">{formatVnd(item.amount)}</span>
              </li>
            ))}
          </ul>
          <Separator />
          <div className="flex items-center justify-between gap-3">
            <span className="text-base leading-6 font-semibold">Tổng</span>
            <span className="flex items-baseline gap-2">
              {oldTotal !== null && oldTotal !== quote.totalPrice && (
                <s className="text-sm text-muted-foreground">
                  <span className="sr-only">Tổng cũ </span>
                  {formatVnd(oldTotal)}
                </s>
              )}
              <span className="text-xl leading-7 font-bold" aria-live="polite">
                {formatVnd(quote.totalPrice)}
              </span>
            </span>
          </div>
        </div>
      );
    }
  }
}

export function PriceSummary({ children, ...props }: Props) {
  return (
    <section
      aria-labelledby="price-summary-title"
      className="flex flex-col gap-3 rounded-xl border bg-background p-4 lg:p-5"
    >
      <div className="flex items-center gap-2">
        <h2 id="price-summary-title" className="text-base leading-6 font-semibold">
          Chi phí
        </h2>
        {props.oldTotal !== null && <Badge variant="secondary">Giá mới</Badge>}
      </div>
      <Body {...props} />
      {children}
    </section>
  );
}
