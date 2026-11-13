"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarX } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/features/browse/components/section-error";
import type { CurrentUser } from "@/features/auth/types";
import { availabilityKey, useAvailability } from "@/features/browse/api";
import { DateStrip } from "@/features/browse/components/date-strip";
import { addDays, isBrowseDate, vnToday } from "@/features/browse/dates";
import { ApiError } from "@/lib/api";
import { availabilityError } from "@/features/browse/errors";
import { useToday } from "@/features/browse/use-today";
import { getErrorMessage } from "@/lib/error-messages";
import { formatWeekdayDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingContextKey, quoteKey, useBookingContext, useCreateBooking, useQuote } from "../api";
import { MAX_DAYS_AHEAD } from "../constants";
import { alreadyBookedBooking, errorCode, isAuthError, priceChangedDetails } from "../errors";
import { durationOptions, fitDuration, startOptions, toInstantRange } from "../options";
import { bookingFormSchema } from "../schema";
import { bookingSearch, parseBookingParams } from "../search-params";
import type { Booking, BookingContext, BookingSelection, CreateBookingBody, Quote } from "../types";
import { BookingAlert } from "./booking-alert";
import { BookingSkeleton, CourtNotFound } from "./booking-skeleton";
import { BookingSuccess } from "./booking-success";
import { ConfirmButton, MobileConfirmBar, useSubmitGuard, type ConfirmMode } from "./confirm-bar";
import { CourtPicker } from "./court-picker";
import { CustomerInfo } from "./customer-info";
import { DurationPicker } from "./duration-picker";
import { PriceSummary, type PriceState } from "./price-summary";
import { StartLegend, StartTimePicker } from "./start-time-picker";
import { BookingHeading } from "./venue-summary";

// Trang /booking/new phía trình duyệt (design booking 4.1–4.5). Điều phối 4 trạng thái: đang tải
// (skeleton), lỗi (Thử lại), không tìm thấy sân, có dữ liệu (form). Lựa chọn (sân, ngày, giờ, thời
// lượng) đọc từ URL một lần lúc mở trang (lọc mềm), sau đó mỗi thay đổi ghi lại URL bằng
// history.replaceState: không thêm lịch sử (Back về trang trước), tải lại / đăng nhập lại giữ nguyên
// lựa chọn (AC-02.1, AC-04.6), và không bắt server render lại trang (router.replace của trang
// force-dynamic sẽ gọi lại requireArea → /api/auth/me mỗi lần bấm).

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

type Result = { booking: Booking; already: boolean };

function BookingForm({ context, user, initial, today }: FormProps) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { venue } = context;

  const [sel, setSel] = useState<BookingSelection>(initial);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [lastBody, setLastBody] = useState<CreateBookingBody | null>(null);
  const [oldTotal, setOldTotal] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const dates = useMemo(
    () => Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)),
    [today],
  );
  const date = dates.includes(sel.date) ? sel.date : today;

  // --- Lưới giờ (dùng lại query của trang cụm sân) -------------------------------------------
  const availability = useAvailability(venue.slug, date);
  const grid = availability.data && !availability.isPlaceholderData ? availability.data : null;
  // Sân tạm ngừng (lưới đã ẩn) thì bỏ khỏi danh sách chọn (COURT_UNAVAILABLE)
  const courts = grid
    ? context.courts.filter((c) => grid.courts.some((g) => g.id === c.id))
    : context.courts;
  const court = courts.find((c) => c.id === sel.courtId) ?? null;
  const cells = (grid && court && grid.courts.find((g) => g.id === court.id)?.cells) || [];
  const options = startOptions(cells);
  // Đổi ngày: hiện mờ lưới cũ (placeholder) tới khi có lưới mới để bố cục không nhảy
  const shownOptions =
    grid === null && court && availability.data
      ? startOptions(availability.data.courts.find((g) => g.id === court.id)?.cells ?? [])
      : options;
  const startValid =
    grid !== null &&
    sel.start !== null &&
    options.some((o) => o.start === sel.start && o.selectable);
  const start = startValid ? sel.start : null;
  const durOptions = durationOptions(cells, start);
  const duration = start !== null ? fitDuration(durOptions, sel.duration) : sel.duration;

  // Chuẩn hoá lựa chọn theo lưới vừa tải (design 4.1): giờ không chọn được → bỏ; thời lượng không
  // hợp với giờ → hạ về mức lớn nhất còn hợp lệ; ngày ngoài 14 ngày → hôm nay. Điều chỉnh state ngay
  // trong render (mẫu "điều chỉnh state theo dữ liệu mới" của React), không lặp vì lần sau đã khớp.
  if (grid !== null && (sel.start !== start || sel.duration !== duration || sel.date !== date)) {
    setSel({ ...sel, date, start, duration });
  }

  // Ghi lựa chọn lên URL (giữ tham số khác)
  useEffect(() => {
    const { search, hash } = window.location;
    const next = bookingSearch(search, sel);
    if (next !== search) window.history.replaceState(null, "", `${pathname}${next}${hash}`);
  }, [sel, pathname]);

  // --- Báo giá ----------------------------------------------------------------------------------
  const params =
    court !== null && start !== null
      ? { courtId: court.id, ...toInstantRange(date, start, duration) }
      : null;
  const quote = useQuote(params);
  const quoteData: Quote | undefined =
    params && quote.data && quote.data.courtId === params.courtId ? quote.data : undefined;
  const quoteReady =
    params !== null &&
    quoteData !== undefined &&
    !quote.isPlaceholderData &&
    !quote.isError &&
    quoteData.startAt === params.startAt &&
    quoteData.endAt === params.endAt;

  // Lỗi nghiệp vụ của báo giá: làm tươi dữ liệu liên quan (design 4.5). Chỉ gọi invalidate (không
  // đổi state ở đây); lưới mới tự làm giờ / sân không hợp lệ bị bỏ chọn qua phần chuẩn hoá ở trên.
  const quoteErrorCode = quote.isError ? errorCode(quote.error) : null;
  useEffect(() => {
    if (quoteErrorCode === "PAST_TIME" || quoteErrorCode === "COURT_UNAVAILABLE") {
      void queryClient.invalidateQueries({ queryKey: availabilityKey(venue.slug, date) });
    }
    if (quoteErrorCode === "NOT_FOUND") {
      void queryClient.invalidateQueries({ queryKey: bookingContextKey(context.courtId) });
    }
  }, [quoteErrorCode, queryClient, venue.slug, date, context.courtId]);

  // OUT_OF_BOOKING_WINDOW (đồng hồ máy khách lệch): về hôm nay. Điều chỉnh trong render, một lần
  // cho mỗi lỗi.
  const [seenQuoteError, setSeenQuoteError] = useState<unknown>(null);
  if (quote.isError && quote.error !== seenQuoteError) {
    setSeenQuoteError(quote.error);
    if (quoteErrorCode === "OUT_OF_BOOKING_WINDOW") setSel({ ...sel, date: today, start: null });
  }

  // --- Gửi đơn ----------------------------------------------------------------------------------
  const mutation = useCreateBooking(venue.slug, date);
  const errorCodeNow = errorCode(submitError);
  const mode: ConfirmMode =
    errorCodeNow === "SERVER_BUSY" ? "retry" : oldTotal !== null ? "price-changed" : "default";

  let request: CreateBookingBody | null = null;
  if (mode === "retry" && lastBody) {
    // SERVER_BUSY: gửi lại đúng dữ liệu cũ
    request = lastBody;
  } else if (quoteReady && params && quoteData) {
    request = { ...params, expectedPrice: quoteData.totalPrice };
  }

  const handleError = (error: unknown, body: CreateBookingBody) => {
    if (isAuthError(error)) {
      const { pathname: path, search } = window.location;
      router.push(`/login?next=${encodeURIComponent(`${path}${search}`)}`);
      return;
    }
    const booking = alreadyBookedBooking(error);
    if (booking) {
      setResult({ booking, already: true });
      return;
    }
    setSubmitError(error);
    const code = errorCode(error);
    if (code === "BOOKING_CONFLICT" || code === "PAST_TIME" || code === "OUTSIDE_OPENING_HOURS") {
      setSel((s) => ({ ...s, start: null }));
    } else if (code === "OUT_OF_BOOKING_WINDOW") {
      // vnToday() tính lại lúc này: `today` của render trước có thể đã cũ (tab mở qua nửa đêm)
      setSel((s) => ({ ...s, date: vnToday(), start: null }));
    } else if (code === "PRICE_CHANGED") {
      const details = priceChangedDetails(error);
      const range = { courtId: body.courtId, startAt: body.startAt, endAt: body.endAt };
      setOldTotal(body.expectedPrice);
      if (details) {
        queryClient.setQueryData<Quote>(quoteKey(range), (old) =>
          old ? { ...old, totalPrice: details.totalPrice, breakdown: details.breakdown } : old,
        );
      }
      void queryClient.invalidateQueries({ queryKey: quoteKey(range) });
    } else if (code === "COURT_UNAVAILABLE") {
      // Lưới mới không còn sân này → sân bị ẩn khỏi danh sách, bỏ chọn sân
      void queryClient.invalidateQueries({ queryKey: availabilityKey(venue.slug, date) });
    } else if (code === "NOT_FOUND") {
      void queryClient.invalidateQueries({ queryKey: bookingContextKey(context.courtId) });
    } else if (code === "NO_PRICE_RULE") {
      void queryClient.invalidateQueries({ queryKey: ["booking", "quote"] });
    } else if (code === "BOOKING_LIMIT_REACHED") {
      setLimitReached(true);
    }
  };

  const submit = useSubmitGuard(mutation.isPending, (body) => {
    // Lớp kiểm tra cuối ở trình duyệt (cùng quy tắc với API); máy chủ vẫn kiểm lại mọi thứ
    if (mode !== "retry") {
      const check = bookingFormSchema().safeParse({ courtId: body.courtId, date, start, duration });
      if (!check.success) {
        // Thường gặp nhất: tab mở qua nửa đêm, ngày đã chọn ra ngoài cửa sổ 14 ngày. Xử lý như khi
        // máy chủ trả OUT_OF_BOOKING_WINDOW (về hôm nay + thông báo); không gửi request → trả false
        // để cổng mở lại.
        const code = isBrowseDate(date) ? "BAD_REQUEST" : "OUT_OF_BOOKING_WINDOW";
        handleError(new ApiError(422, code, ""), body);
        return false;
      }
    }
    setSubmitError(null);
    setLastBody(body);
    mutation.mutate(body, {
      onSuccess: (booking) => {
        setOldTotal(null);
        setResult({ booking, already: false });
      },
      onError: (error) => handleError(error, body),
    });
    return true;
  });

  // Thao tác của khách: bỏ khối báo lỗi cũ (trừ giới hạn 10 đơn: vẫn khoá nút)
  const update = (patch: Partial<BookingSelection>) => {
    setSubmitError(null);
    setOldTotal(null);
    setSel((s) => ({ ...s, ...patch }));
  };

  if (result) {
    return (
      <Shell venue={venue}>
        <BookingSuccess
          booking={result.booking}
          already={result.already}
          onBookMore={() => {
            mutation.reset();
            setResult(null);
            setLastBody(null);
            update({ start: null });
          }}
        />
      </Shell>
    );
  }

  // --- Thẻ Chi phí --------------------------------------------------------------------------
  let priceState: PriceState;
  if (court === null) priceState = { kind: "no-court" };
  else if (start === null) {
    priceState = sel.start !== null && grid === null ? { kind: "loading" } : { kind: "no-start" };
  } else if (quote.isError && !quote.isFetching) {
    priceState = { kind: "error", error: quote.error, onRetry: () => void quote.refetch() };
  } else if (quoteData) {
    priceState = {
      kind: "ready",
      quote: quoteData,
      stale: quote.isPlaceholderData || quote.isFetching,
    };
  } else priceState = { kind: "loading" };

  const courtLabel = court ? `${court.name} · ${court.sport.name}` : null;
  const buttonProps = {
    request,
    pending: mutation.isPending,
    locked: limitReached,
    mode,
    onConfirm: submit,
  };

  return (
    <Shell venue={venue}>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-8">
          <Step id="step-court" title="Sân con">
            <CourtPicker
              courts={courts}
              selectedId={court?.id ?? null}
              onSelect={(id) => update({ courtId: id })}
            />
          </Step>

          <Step id="step-date" title="Ngày">
            <DateStrip
              dates={dates}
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
              availability={availability}
              gridReady={grid !== null}
              options={shownOptions}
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
              options={durOptions}
              value={duration}
              start={start}
              onChange={(minutes) => update({ duration: minutes })}
            />
          </Step>
        </div>

        <aside
          aria-label="Tóm tắt đơn"
          className="mt-8 flex flex-col gap-4 lg:sticky lg:top-6 lg:mt-0"
        >
          <PriceSummary state={priceState} date={date} courtLabel={courtLabel} oldTotal={oldTotal}>
            <div className="hidden flex-col gap-3 lg:flex">
              {submitError !== null && <BookingAlert error={submitError} />}
              <ConfirmButton {...buttonProps} className="w-full" />
            </div>
          </PriceSummary>
          <CustomerInfo user={user} />
        </aside>
      </div>

      <MobileConfirmBar
        {...buttonProps}
        totalPrice={priceState.kind === "ready" ? priceState.quote.totalPrice : null}
        minutes={start !== null ? duration : null}
        priceChanged={oldTotal !== null}
        alert={submitError !== null ? <BookingAlert error={submitError} /> : undefined}
      />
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
  options: ReturnType<typeof startOptions>;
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
