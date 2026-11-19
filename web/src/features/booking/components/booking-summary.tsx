"use client";

import type { ReactNode } from "react";
import { formatDuration } from "@/lib/format";
import type { PriceState } from "../price-state";
import type { CreateBookingBody, CreateRecurringBody, Quote } from "../types";
import type { useBookingSubmit } from "../use-booking-submit";
import type { useRecurringBooking } from "../use-recurring-booking";
import { BookingAlert } from "./booking-alert";
import { ConfirmButton, MobileConfirmBar, type ConfirmButtonProps } from "./confirm-bar";
import { PriceSummary } from "./price-summary";
import { RecurringPreview } from "./recurring-preview";

// Phần tóm tắt + nút xác nhận theo kiểu đặt (tách khỏi BookingForm, review recurring-booking gợi ý
// 5). "Một lần": thẻ Chi phí + báo giá; "Định kỳ": thẻ Các buổi + xem trước chuỗi. Mỗi kiểu có một
// thẻ ở cột phải (nút trong thẻ ở desktop) và một thanh dính đáy (< 1024px).

type OnceProps = {
  kind: "once";
  booking: ReturnType<typeof useBookingSubmit>;
  priceState: PriceState<Quote>;
  date: string;
  courtLabel: string | null;
  start: string | null;
  duration: number;
};

type SeriesProps = {
  kind: "recurring";
  series: ReturnType<typeof useRecurringBooking>;
  weeks: number;
};

export type SummaryProps = OnceProps | SeriesProps;

/** Nút, khối báo lỗi và số liệu của thanh đáy cho một kiểu đặt. */
type ConfirmParts<B> = {
  button: ConfirmButtonProps<B>;
  alert: ReactNode;
  totalPrice: string | null;
  caption: string | null;
  priceChanged: boolean;
};

function onceParts({ booking, priceState, start, duration }: OnceProps) {
  return {
    button: {
      request: booking.request,
      pending: booking.pending,
      locked: booking.limitReached,
      mode: booking.mode,
      onConfirm: booking.submit,
    },
    alert: booking.submitError !== null ? <BookingAlert error={booking.submitError} /> : null,
    totalPrice: priceState.kind === "ready" ? priceState.quote.totalPrice : null,
    caption: start !== null ? formatDuration(duration) : null,
    priceChanged: booking.oldTotal !== null,
  } satisfies ConfirmParts<CreateBookingBody>;
}

function seriesParts({ series, weeks }: SeriesProps) {
  const ready = series.state.kind === "ready" ? series.state.quote : null;
  return {
    button: {
      request: series.request,
      pending: series.pending,
      locked: series.limitReached,
      mode: series.mode,
      label: `Xác nhận đặt ${weeks} buổi`,
      pendingLabel: "Đang đặt…",
      onConfirm: series.submit,
    },
    alert:
      series.submitError !== null ? <BookingAlert error={series.submitError} recurring /> : null,
    totalPrice: ready?.totalPrice ?? null,
    // Số buổi lấy cùng nguồn với tổng (review Nên sửa 4): đang đổi số tuần, xem trước cũ còn hiện
    // mờ thì số buổi vẫn khớp tổng đang hiện, không nhảy trước sang số tuần mới.
    caption: `${ready?.weeks ?? weeks} buổi`,
    priceChanged: series.oldTotal !== null,
  } satisfies ConfirmParts<CreateRecurringBody>;
}

function CardFooter<B>({ button, alert }: Pick<ConfirmParts<B>, "button" | "alert">) {
  return (
    <div className="hidden flex-col gap-3 lg:flex">
      {alert}
      <ConfirmButton {...button} className="w-full" />
    </div>
  );
}

function Bar<B>({ button, alert, ...bar }: ConfirmParts<B>) {
  return <MobileConfirmBar {...button} {...bar} alert={alert} />;
}

/** Thẻ ở cột phải: Chi phí hoặc Các buổi; desktop có khối báo lỗi + nút cuối thẻ. */
export function SummaryCard(props: SummaryProps) {
  if (props.kind === "once") {
    return (
      <PriceSummary
        state={props.priceState}
        date={props.date}
        courtLabel={props.courtLabel}
        oldTotal={props.booking.oldTotal}
      >
        <CardFooter {...onceParts(props)} />
      </PriceSummary>
    );
  }
  return (
    <RecurringPreview
      state={props.series.state}
      weeks={props.weeks}
      oldTotal={props.series.oldTotal}
    >
      <CardFooter {...seriesParts(props)} />
    </RecurringPreview>
  );
}

/** Thanh dính đáy trên điện thoại / máy tính bảng. */
export function SummaryBar(props: SummaryProps) {
  return props.kind === "once" ? <Bar {...onceParts(props)} /> : <Bar {...seriesParts(props)} />;
}
