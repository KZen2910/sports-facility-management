"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { EmptyState } from "@/components/feedback/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { CurrentUser } from "@/features/auth/types";
import type { useAvailability } from "@/features/browse/api";
import { DateStrip } from "@/features/browse/components/date-strip";
import { SectionError } from "@/components/feedback/section-error";
import { GridFreshness } from "@/features/browse/components/grid-freshness";
import { availabilityError } from "@/features/browse/errors";
import { useSlotsRealtime } from "@/features/browse/use-slots-realtime";
import { useToday } from "@/features/browse/use-today";
import type { RealtimeMode, SlotsChange } from "@/features/browse/slots-stream";
import { LEGAL_PAGES } from "@/features/legal/pages";
import { isApiError } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-messages";
import { formatWeekdayDate } from "@/lib/format";
import { bookingContextKey, useBookingContext } from "../api";
import { errorCode } from "../errors";
import type { StartOption } from "../options";
import { derivePriceState } from "../price-state";
import { recurrenceSummary } from "../recurring";
import { parseBookingParams } from "../search-params";
import type { BookingContext, BookingSelection } from "../types";
import { useBookingQuote } from "../use-booking-quote";
import { useBookingSelection } from "../use-booking-selection";
import { suggestAlternatives, type Suggestion } from "../suggestions";
import { useBookingSubmit } from "../use-booking-submit";
import { useRecurringBooking } from "../use-recurring-booking";
import { useRecurringPreviewRefresh } from "../use-recurring-preview-refresh";
import { BookingModePicker } from "./booking-mode-picker";
import { BookingSkeleton, CourtNotFound } from "./booking-skeleton";
import { BookingSteps, currentBookingStep, type BookingStep } from "./booking-steps";
import { ConflictSuggestions } from "./conflict-suggestions";
import { LostNotice } from "./lost-notice";
import { BookingSuccess } from "./booking-success";
import { SummaryBar, SummaryCard, type SummaryProps } from "./booking-summary";
import { CourtPicker } from "./court-picker";
import { CustomerInfo } from "./customer-info";
import { DurationPicker } from "./duration-picker";
import { RecurringSuccess } from "./recurring-success";
import { StartLegend, StartTimePicker } from "./start-time-picker";
import { BookingHeading } from "./venue-summary";
import { WeeksPicker } from "./weeks-picker";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { cn } from "@/lib/utils";

// Trang /booking/new phía trình duyệt (design booking 4.1–4.5). Điều phối 4 trạng thái: đang tải
// (skeleton), lỗi (Thử lại), không tìm thấy sân, có dữ liệu (form). Lựa chọn (sân, ngày, giờ, thời
// lượng) đọc từ URL một lần lúc mở trang (lọc mềm), sau đó mỗi thay đổi ghi lại URL bằng
// history.replaceState: không thêm lịch sử (Back về trang trước), tải lại / đăng nhập lại giữ nguyên
// lựa chọn (AC-02.1, AC-04.6), và không bắt server render lại trang (router.replace của trang
// force-dynamic sẽ gọi lại requireArea → /api/auth/me mỗi lần bấm).
// BookingForm chỉ ghép giao diện; logic nằm trong useBookingSelection (lựa chọn + URL),
// useBookingQuote (báo giá), useBookingSubmit (gửi đơn, bảng mã lỗi → hành động),
// derivePriceState (hàm thuần, thẻ Chi phí) và useRecurringBooking (chế độ Định kỳ hằng tuần: xem
// trước + đặt chuỗi, thẻ Các buổi thay thẻ Chi phí, design recurring-booking 4.2). Thẻ tóm tắt và
// thanh xác nhận theo kiểu đặt nằm ở booking-summary.tsx.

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
    <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-8 py-4 lg:py-10")}>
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
  const queryClient = useQueryClient();
  // Đang gửi đơn / chờ "Thử lại": lưới đổi cũng không được bỏ giờ đang chọn (realtime-slots 4.3)
  const [hold, setHold] = useState(false);
  const selection = useBookingSelection(initial, context, today, hold);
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
    setHold,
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
    setHold,
  });

  // Real-time chỉ để hiển thị: lưới đổi thì làm mới ngầm, giờ mất thì báo; đặt sân vẫn do máy chủ quyết
  // định (409). Đóng luồng ở màn thành công.
  const done = series.result !== null || booking.result !== null;
  const seriesDates = series.state.kind === "ready" ? series.state.quote.sessions : null;
  const previewRefresh = useRecurringPreviewRefresh({
    active: isRecurring && !done,
    sessionDates: seriesDates?.map((session) => session.date) ?? [],
  });
  const { mode: realtimeMode } = useSlotsRealtime({
    slug: venue.slug,
    date,
    loaded: selection.gridReady,
    enabled: !done,
    onSlots: (message: SlotsChange) => {
      previewRefresh.onSlots(message);
      if (message.scope === "venue") {
        // Cấu hình cụm đổi (giá, sân, giờ mở cửa): báo giá, sân con của cụm cũng có thể đổi
        void queryClient.invalidateQueries({ queryKey: ["booking", "quote"] });
        void queryClient.invalidateQueries({ queryKey: bookingContextKey(context.courtId) });
      }
    },
    onReady: previewRefresh.onReady,
  });

  const update = (patch: Partial<BookingSelection>) => {
    booking.clearFeedback();
    series.clearFeedback();
    selection.clearLost();
    setHold(false);
    setSel((s) => ({ ...s, ...patch }));
  };

  if (series.result) {
    return (
      <Shell venue={venue} step={3}>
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
      <Shell venue={venue} step={3}>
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

  // Gợi ý giờ khi đặt một lần bị trùng: dùng lưới vừa tải lại của đúng ngày đã thử (null: đang tải)
  const conflict = isRecurring ? null : booking.conflict;
  let suggestions: Suggestion[] | null = null;
  if (conflict && conflict.date === date) {
    const { data, isFetching } = selection.availability;
    if (data && !isFetching && data.date === conflict.date) {
      suggestions = suggestAlternatives(data.courts, conflict);
    }
  } else if (conflict) {
    suggestions = [];
  }
  const noSuggestions = conflict !== null && suggestions !== null && suggestions.length === 0;

  // Giờ mất do lưới đổi (không phải do bấm xác nhận): dùng lại gợi ý. Chỉ ẩn khi chưa có lưới của đúng
  // ngày, KHÔNG ẩn khi đang làm mới ngầm (tránh nháy). 409 ưu tiên: một ô thông báo duy nhất.
  const lost = conflict === null ? selection.lost : null;
  const lostGrid = selection.availability.data;
  const lostSuggestions: Suggestion[] | null =
    lost && lostGrid && lostGrid.date === lost.date && !selection.availability.isPlaceholderData
      ? suggestAlternatives(lostGrid.courts, lost)
      : null;
  const lostLink =
    lost && lostSuggestions !== null && lostSuggestions.length === 0
      ? `/venues/${venue.slug}?date=${date}`
      : null;

  const priceState = derivePriceState({
    hasCourt: court !== null,
    start,
    waitingForGrid,
    quote,
    quoteData,
    onRetry: () => void quote.refetch(),
  });
  const summary: SummaryProps = isRecurring
    ? {
        kind: "recurring",
        series,
        weeks,
        courtName: court?.name ?? null,
        date,
        start,
        duration,
      }
    : {
        kind: "once",
        booking,
        priceState,
        date,
        courtLabel: court ? `${court.name} · ${court.sport.name}` : null,
        courtName: court?.name ?? null,
        start,
        duration,
        conflictLink: noSuggestions ? `/venues/${venue.slug}?date=${date}` : null,
      };

  return (
    <Shell venue={venue} step={currentBookingStep({ hasStart: start !== null, done: false })}>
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
              mode={realtimeMode}
            />
          </Step>

          <LostNotice lost={lost} scheduleLink={lostLink} />

          {lost && (
            <ConflictSuggestions
              suggestions={lostSuggestions}
              duration={lost.duration}
              attemptedCourtId={lost.courtId}
              onPick={(pick) =>
                update({ courtId: pick.courtId, start: pick.start, duration: lost.duration })
              }
            />
          )}

          {conflict && (
            <ConflictSuggestions
              suggestions={suggestions}
              duration={conflict.duration}
              attemptedCourtId={conflict.courtId}
              onPick={(pick) =>
                update({ courtId: pick.courtId, start: pick.start, duration: conflict.duration })
              }
            />
          )}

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
          <SummaryCard {...summary} />
          <CustomerInfo user={user} />
          <p className="text-sm text-muted-foreground">
            Huỷ được trong Đơn của tôi khi còn ít nhất 24 giờ trước giờ chơi.{" "}
            <Link
              href={LEGAL_PAGES.cancellation.href}
              className="font-medium text-primary underline underline-offset-4"
            >
              Xem chính sách huỷ đơn
            </Link>
          </p>
        </aside>
      </div>

      <SummaryBar {...summary} />
    </Shell>
  );
}

function Shell({
  venue,
  step,
  children,
}: {
  venue: BookingContext["venue"];
  step: BookingStep;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-8 pt-4 lg:py-10")}>
      <BookingHeading venue={venue} />
      {step === 3 ? (
        // Trang thành công: khối 560px đặt giữa, thanh tiến trình rộng bằng khối
        <div className="flex w-full flex-col gap-8 lg:mx-auto lg:max-w-[560px]">
          <BookingSteps current={step} />
          {children}
        </div>
      ) : (
        <>
          <BookingSteps current={step} />
          <div className="flex flex-col">{children}</div>
        </>
      )}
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
        <h2 id={id} className="type-h2">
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
  mode: RealtimeMode;
};

function StartSection({
  hasCourt,
  availability,
  gridReady,
  options,
  selection,
  onSelect,
  mode,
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
  // Làm mới ngầm lỗi (cùng ngày, còn lưới cũ): im lặng, giữ lưới. Riêng 404 cụm ngừng thì hiện khối
  // lỗi; đổi ngày mà lỗi (lưới cũ chỉ là placeholder) vẫn báo như trước.
  const error: unknown = availability.error;
  const showingOld: boolean = availability.isPlaceholderData;
  const venueGone = isApiError(error) && error.code === "VENUE_NOT_FOUND";
  if (error && (!availability.data || venueGone)) {
    const { title, message, retry } = availabilityError(error);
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
      {Boolean(error) && showingOld && (
        <p role="alert" className="text-sm text-destructive">
          {availabilityError(error).message}
        </p>
      )}
      {noneFree && (
        <EmptyState
          illustration="calendar"
          title="Ngày này đã hết giờ trống, hãy chọn ngày khác hoặc sân khác"
        />
      )}
      <StartTimePicker
        options={options}
        selection={selection}
        onSelect={onSelect}
        dimmed={!gridReady}
      />
      {availability.data && (
        <GridFreshness mode={mode} generatedAt={availability.data.generatedAt} />
      )}
    </div>
  );
}
