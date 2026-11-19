"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { CalendarX } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { CurrentUser } from "@/features/auth/types";
import type { useAvailability } from "@/features/browse/api";
import { DateStrip } from "@/features/browse/components/date-strip";
import { SectionError } from "@/components/feedback/section-error";
import { availabilityError } from "@/features/browse/errors";
import { useToday } from "@/features/browse/use-today";
import { getErrorMessage } from "@/lib/error-messages";
import { formatDuration, formatWeekdayDate } from "@/lib/format";
import { useBookingContext } from "../api";
import { errorCode } from "../errors";
import type { StartOption } from "../options";
import { derivePriceState } from "../price-state";
import { recurrenceSummary } from "../recurring";
import { parseBookingParams } from "../search-params";
import type { BookingContext, BookingSelection } from "../types";
import { useBookingQuote } from "../use-booking-quote";
import { useBookingSelection } from "../use-booking-selection";
import { useBookingSubmit } from "../use-booking-submit";
import { useRecurringBooking } from "../use-recurring-booking";
import { BookingAlert } from "./booking-alert";
import { BookingModePicker } from "./booking-mode-picker";
import { BookingSkeleton, CourtNotFound } from "./booking-skeleton";
import { BookingSuccess } from "./booking-success";
import { ConfirmButton, MobileConfirmBar } from "./confirm-bar";
import { CourtPicker } from "./court-picker";
import { CustomerInfo } from "./customer-info";
import { DurationPicker } from "./duration-picker";
import { PriceSummary } from "./price-summary";
import { RecurringPreview } from "./recurring-preview";
import { RecurringSuccess } from "./recurring-success";
import { StartLegend, StartTimePicker } from "./start-time-picker";
import { BookingHeading } from "./venue-summary";
import { WeeksPicker } from "./weeks-picker";

// Trang /booking/new phía trình duyệt (design booking 4.1–4.5). Điều phối 4 trạng thái: đang tải
// (skeleton), lỗi (Thử lại), không tìm thấy sân, có dữ liệu (form). Lựa chọn (sân, ngày, giờ, thời
// lượng) đọc từ URL một lần lúc mở trang (lọc mềm), sau đó mỗi thay đổi ghi lại URL bằng
// history.replaceState: không thêm lịch sử (Back về trang trước), tải lại / đăng nhập lại giữ nguyên
// lựa chọn (AC-02.1, AC-04.6), và không bắt server render lại trang (router.replace của trang
// force-dynamic sẽ gọi lại requireArea → /api/auth/me mỗi lần bấm).
// BookingForm chỉ ghép giao diện; logic nằm trong useBookingSelection (lựa chọn + URL),
// useBookingQuote (báo giá), useBookingSubmit (gửi đơn, bảng mã lỗi → hành động),
// derivePriceState (hàm thuần, thẻ Chi phí) và useRecurringBooking (chế độ Định kỳ hằng tuần: xem
// trước + đặt chuỗi, thẻ Các buổi thay thẻ Chi phí, design recurring-booking 4.2).

const NOT_FOUND_CODES = new Set(["COURT_NOT_FOUND", "NOT_FOUND"]);

export function BookingPage({ user }: { user: CurrentUser }) {
  const searchParams = useSearchParams();
  const today = useToday();
  const [initial] = useState(() => parseBookingParams(searchParams, today));
  // Cụm được tra theo sân con trên URL lúc mở trang; đổi sân con trong cùng cụm không tải lại cụm
  const anchorId = initial.courtId;
  const context = useBookingContext(anchorId);

  let body: React.ReactNode;
  if (
    anchorId === null ||
    (context.isError && NOT_FOUND_CODES.has(errorCode(context.error) ?? ""))
  ) {
    body = <CourtNotFound />;
  } else if (context.isPending) {
    body = <BookingSkeleton />;
  } else if (!context.data) {
    body = (
      <SectionError
        title="Không tải được thông tin sân"
        message={getErrorMessage(context.error)}
        onRetry={() => context.refetch()}
      />
    );
  } else {
    return <BookingForm context={context.data} user={user} initial={initial} today={today} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-4 lg:py-10">
      <BookingHeading />
      {body}
    </div>
  );
}

type FormProps = {
  context: BookingContext;
  user: CurrentUser;
  initial: BookingSelection;
  today: string;
};

function BookingForm({ context, user, initial, today }: FormProps) {
  const { venue } = context;
  const selection = useBookingSelection(initial, context, today);
  const { court, date, start, duration, setSel } = selection;
  const { mode: bookingMode, weeks } = selection.sel;
  const isRecurring = bookingMode === "recurring";
  const waitingForGrid = selection.sel.start !== null && !selection.gridReady;

  // Chế độ định kỳ không gọi báo giá một lần (xem trước đã có giá, design 4.3)
  const { quote, quoteData, quoteReady, params } = useBookingQuote({
    courtId: isRecurring ? null : (court?.id ?? null),
    date,
    start,
    duration,
    slug: venue.slug,
    contextCourtId: context.courtId,
    onOutOfWindow: () => setSel((s) => ({ ...s, date: today, start: null })),
  });

  const booking = useBookingSubmit({
    slug: venue.slug,
    date,
    start,
    duration,
    contextCourtId: context.courtId,
    setSel,
    quotedRequest:
      quoteReady && params && quoteData ? { ...params, expectedPrice: quoteData.totalPrice } : null,
  });

  const series = useRecurringBooking({
    active: isRecurring,
    courtId: court?.id ?? null,
    date,
    start,
    duration,
    weeks,
    waitingForGrid,
    slug: venue.slug,
    contextCourtId: context.courtId,
    setSel,
  });

  const update = (patch: Partial<BookingSelection>) => {
    booking.clearFeedback();
    series.clearFeedback();
    setSel((s) => ({ ...s, ...patch }));
  };

  if (series.result) {
    return (
      <Shell venue={venue}>
        <RecurringSuccess
          recurring={series.result.recurring}
          already={series.result.already}
          onBookMore={() => {
            series.reset();
            update({ start: null });
          }}
        />
      </Shell>
    );
  }

  if (booking.result) {
    return (
      <Shell venue={venue}>
        <BookingSuccess
          booking={booking.result.booking}
          already={booking.result.already}
          onBookMore={() => {
            booking.reset();
            update({ start: null });
          }}
        />
      </Shell>
    );
  }

  const priceState = derivePriceState({
    hasCourt: court !== null,
    start,
    waitingForGrid,
    quote,
    quoteData,
    onRetry: () => void quote.refetch(),
  });
  const { oldTotal, submitError } = booking;
  const courtLabel = court ? `${court.name} · ${court.sport.name}` : null;
  const buttonProps = {
    request: booking.request,
    pending: booking.pending,
    locked: booking.limitReached,
    mode: booking.mode,
    onConfirm: booking.submit,
  };
  const onceAlert = submitError !== null ? <BookingAlert error={submitError} /> : undefined;

  const seriesButtonProps = {
    request: series.request,
    pending: series.pending,
    locked: series.limitReached,
    mode: series.mode,
    label: `Xác nhận đặt ${weeks} buổi`,
    pendingLabel: "Đang đặt…",
    onConfirm: series.submit,
  };
  const seriesAlert =
    series.submitError !== null ? <BookingAlert error={series.submitError} recurring /> : undefined;
  const seriesTotal = series.state.kind === "ready" ? series.state.quote.totalPrice : null;

  return (
    <Shell venue={venue}>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-8">
          <Step id="step-court" title="Sân con">
            <CourtPicker
              courts={selection.courts}
              selectedId={court?.id ?? null}
              onSelect={(id) => update({ courtId: id })}
            />
          </Step>

          <Step id="step-date" title={isRecurring ? "Ngày bắt đầu" : "Ngày"}>
            <DateStrip
              dates={selection.dates}
              today={today}
              value={date}
              onChange={(next) => update({ date: next })}
            />
          </Step>

          <Step
            id="step-start"
            title="Giờ bắt đầu"
            subtitle={`${formatWeekdayDate(date)} · mỗi ô 30 phút, đặt tối thiểu 1 giờ`}
          >
            <StartSection
              hasCourt={court !== null}
              availability={selection.availability}
              gridReady={selection.gridReady}
              options={selection.shownOptions}
              selection={start !== null ? { start, minutes: duration } : null}
              onSelect={(next) => update({ start: next })}
            />
          </Step>

          <Step
            id="step-duration"
            title="Thời lượng"
            subtitle="Lựa chọn bị gạch: trùng giờ đã đặt, giờ nghỉ hoặc quá giờ đóng cửa"
          >
            <DurationPicker
              options={selection.durOptions}
              value={duration}
              start={start}
              onChange={(minutes) => update({ duration: minutes })}
            />
          </Step>

          <div className="flex flex-col gap-4">
            <BookingModePicker value={bookingMode} onChange={(mode) => update({ mode })} />
            {isRecurring && (
              <WeeksPicker
                weeks={weeks}
                summary={
                  start !== null ? recurrenceSummary({ date, start, duration, weeks }) : null
                }
                onChange={(next) => update({ weeks: next })}
              />
            )}
          </div>
        </div>

        <aside
          aria-label="Tóm tắt đơn"
          className="mt-8 flex flex-col gap-4 lg:sticky lg:top-6 lg:mt-0"
        >
          {isRecurring ? (
            <RecurringPreview state={series.state} weeks={weeks} oldTotal={series.oldTotal}>
              <div className="hidden flex-col gap-3 lg:flex">
                {seriesAlert}
                <ConfirmButton {...seriesButtonProps} className="w-full" />
              </div>
            </RecurringPreview>
          ) : (
            <PriceSummary
              state={priceState}
              date={date}
              courtLabel={courtLabel}
              oldTotal={oldTotal}
            >
              <div className="hidden flex-col gap-3 lg:flex">
                {onceAlert}
                <ConfirmButton {...buttonProps} className="w-full" />
              </div>
            </PriceSummary>
          )}
          <CustomerInfo user={user} />
        </aside>
      </div>

      {isRecurring ? (
        <MobileConfirmBar
          {...seriesButtonProps}
          totalPrice={seriesTotal}
          caption={`${weeks} buổi`}
          priceChanged={series.oldTotal !== null}
          alert={seriesAlert}
        />
      ) : (
        <MobileConfirmBar
          {...buttonProps}
          totalPrice={priceState.kind === "ready" ? priceState.quote.totalPrice : null}
          caption={start !== null ? formatDuration(duration) : null}
          priceChanged={oldTotal !== null}
          alert={onceAlert}
        />
      )}
    </Shell>
  );
}

function Shell({ venue, children }: { venue: BookingContext["venue"]; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pt-4 lg:py-10">
      <BookingHeading venue={venue} />
      <div className="flex flex-col">{children}</div>
    </div>
  );
}

function Step({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-xl leading-7 font-semibold">
          {title}
        </h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

type StartSectionProps = {
  hasCourt: boolean;
  availability: ReturnType<typeof useAvailability>;
  gridReady: boolean;
  options: StartOption[];
  selection: { start: string; minutes: number } | null;
  onSelect: (start: string) => void;
};

function StartSection({
  hasCourt,
  availability,
  gridReady,
  options,
  selection,
  onSelect,
}: StartSectionProps) {
  if (!hasCourt) {
    return <p className="text-sm text-muted-foreground">Chọn sân con để xem giờ trống.</p>;
  }
  if (availability.isPending) {
    return (
      <div
        role="status"
        aria-label="Đang tải lịch sân"
        className="grid grid-cols-4 gap-2 lg:grid-cols-8"
      >
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-13" />
        ))}
      </div>
    );
  }
  if (availability.isError && !availability.data) {
    const { title, message, retry } = availabilityError(availability.error);
    return (
      <SectionError
        title={title}
        message={message}
        retry={retry}
        onRetry={() => void availability.refetch()}
      />
    );
  }
  const noneFree = gridReady && !options.some((o) => o.selectable);
  return (
    <div className="flex flex-col gap-3">
      <StartLegend />
      {availability.isError && (
        <p role="alert" className="text-sm text-destructive">
          {availabilityError(availability.error).message}
        </p>
      )}
      {noneFree && (
        <EmptyState
          icon={<CalendarX aria-hidden="true" />}
          title="Ngày này đã hết giờ trống, hãy chọn ngày khác hoặc sân khác"
        />
      )}
      <StartTimePicker
        options={options}
        selection={selection}
        onSelect={onSelect}
        dimmed={!gridReady}
      />
    </div>
  );
}
