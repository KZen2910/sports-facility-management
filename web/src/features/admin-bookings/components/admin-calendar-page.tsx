"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, MapPinOff, Store } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, vnDateOf } from "@/features/browse/dates";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { ScheduleGrid } from "@/features/staff-schedule/components/schedule-grid";
import { ScheduleSkeleton } from "@/features/staff-schedule/components/schedule-skeleton";
import { useVenueList } from "@/features/venues/api";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatWeekRange } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { isAdminDate } from "@/lib/validation/admin-bookings";
import { adminCalendarKey, useAdminCalendar } from "../api";
import {
  calendarHref,
  pickDay,
  pickVenueId,
  toDaySchedule,
  weekDays,
  weekStartOf,
} from "../calendar";
import {
  CALENDAR_LOAD_ERROR_TITLE,
  VENUE_NOT_FOUND_MESSAGE,
  isForbidden,
  isVenueNotFound,
  readErrorMessage,
} from "../errors";
import { readBookingId } from "../search-params";
import type { AdminCalendar, AdminCalendarResponse } from "../types";
import { BookingDetailSheet } from "./booking-detail-sheet";
import { DayStrip } from "./day-strip";
import { WeekSummary } from "./week-summary";
import { WeekTable } from "./week-table";

// /admin/calendar phía trình duyệt (design 4.2, US-05). Cụm + tuần (+ ngày trên điện thoại, đơn
// đang mở) nằm trên URL. Cụm: `?venueId` đúng dạng → dùng (kể cả cụm ngừng), thiếu / sai → cụm đầu
// A→Z (replace, Q12); API 404 → toast + về cụm mặc định. Tuần: `?week` hợp lệ → Thứ Hai của tuần
// đó; thiếu / sai → API tự lấy tuần này theo giờ máy chủ rồi ghi weekStart lên URL. "Tuần này" và
// cột hôm nay theo serverTime (useServerNow), không theo đồng hồ máy. ≥ 1024px bảng tuần; < 1024px
// dải ngày + ScheduleGrid của /staff (dùng lại nguyên).

const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

const first = (values: string[]): string | null => (values.length === 1 ? values[0] : null);

export function AdminCalendarPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const wide = useMediaQuery("(min-width: 1024px)");
  const venueSelectId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const venueParam = first(searchParams.getAll("venueId"));
  const weekParam = first(searchParams.getAll("week"));
  const dayParam = first(searchParams.getAll("day"));
  const bookingParam = readBookingId(searchParams);

  // --- Cụm ---
  const venuesQuery = useVenueList({ q: "", status: "active", page: 1, pageSize: 50 });
  const venueList = venuesQuery.data?.data;
  const venues = venueList ?? [];
  const venueId = venuesQuery.data ? pickVenueId(venues, venueParam) : null;

  // --- Tuần ---
  const week = weekParam && isAdminDate(weekParam) ? weekStartOf(weekParam) : null;
  const calQuery = useAdminCalendar(venueId, week);
  const calendar = calQuery.data?.data;
  const serverNow = useServerNow(calQuery.data?.meta.serverTime, calQuery.dataUpdatedAt);
  const today = serverNow !== null ? vnDateOf(new Date(serverNow)) : null;
  const weekStart = calendar?.weekStart ?? week;
  const day = weekStart ? pickDay(weekStart, dayParam, today) : null;

  const calError = calQuery.isError ? calQuery.error : null;
  const venuesError = venuesQuery.isError ? venuesQuery.error : null;
  const authRedirect = useAuthRedirect(calError ?? venuesError);
  const forbidden = isForbidden(calError) || isForbidden(venuesError);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  // URL luôn ghi cụm + tuần đang xem (replace, không thêm lịch sử): cụm mặc định, tuần này do API
  // tính, `week` giữa tuần → Thứ Hai. Lịch "tuần này" chép sang key của tuần cụ thể để không tải lại.
  useEffect(() => {
    if (venueId === null) return;
    const resolvedWeek = calendar?.weekStart ?? week;
    if (calendar && week === null) {
      queryClient.setQueryData<AdminCalendarResponse>(
        adminCalendarKey(venueId, calendar.weekStart),
        calQuery.data,
      );
    }
    if (venueParam === String(venueId) && (resolvedWeek === null || weekParam === resolvedWeek)) {
      return;
    }
    replaceUrl(
      calendarHref({ venueId, week: resolvedWeek, day: dayParam, bookingId: bookingParam }),
    );
  }, [
    venueId,
    venueParam,
    week,
    weekParam,
    dayParam,
    bookingParam,
    calendar,
    calQuery.data,
    queryClient,
  ]);

  // Cụm trên URL không tồn tại (404) → toast + về cụm đầu danh sách
  const notFoundFor = useRef<number | null>(null);
  const venueMissing = isVenueNotFound(calError);
  useEffect(() => {
    if (!venueMissing || venueId === null || notFoundFor.current === venueId) return;
    notFoundFor.current = venueId;
    toast.error(VENUE_NOT_FOUND_MESSAGE);
    const fallback = venueList?.[0]?.id;
    if (fallback !== undefined && fallback !== venueId) {
      replaceUrl(calendarHref({ venueId: fallback, week }));
    }
  }, [venueMissing, venueId, venueList, week]);

  const goWeek = (target: string | null) => pushUrl(calendarHref({ venueId, week: target }));

  const heading = (
    <h1
      ref={headingRef}
      tabIndex={-1}
      className="text-2xl font-semibold tracking-tight focus-visible:outline-none"
    >
      Lịch tổng
    </h1>
  );

  const body = (() => {
    if (venuesQuery.isPending || authRedirect || forbidden) return <CalendarSkeleton />;
    if (!venuesQuery.data) {
      return (
        <SectionError
          title={CALENDAR_LOAD_ERROR_TITLE}
          message={readErrorMessage(venuesQuery.error)}
          onRetry={() => void venuesQuery.refetch()}
        />
      );
    }
    if (venues.length === 0 || venueId === null) {
      return (
        <EmptyState
          icon={<Store aria-hidden="true" />}
          title="Chưa có cụm sân"
          description="Thêm cụm sân và sân con để xem lịch tổng."
          action={
            <Button asChild variant="outline" className={TOUCH_TARGET}>
              <Link href="/admin/venues">Quản lý cụm sân</Link>
            </Button>
          }
        />
      );
    }
    const currentVenueListed = venues.some((v) => v.id === venueId);
    const toolbar = (
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex w-full flex-col gap-1.5 sm:max-w-sm">
          <label htmlFor={venueSelectId} className="text-sm font-medium">
            Cụm sân
          </label>
          <select
            id={venueSelectId}
            value={String(venueId)}
            onChange={(event) =>
              pushUrl(calendarHref({ venueId: Number(event.target.value), week: weekStart }))
            }
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:h-9"
          >
            {venues.map((v) => (
              <option key={v.id} value={String(v.id)}>
                {v.name}
              </option>
            ))}
            {!currentVenueListed && (
              <option value={String(venueId)}>
                {calendar && calendar.venue.id === venueId
                  ? `${calendar.venue.name}${calendar.venue.isActive ? "" : " (Ngừng hoạt động)"}`
                  : `Cụm #${venueId}`}
              </option>
            )}
          </select>
        </div>
        <WeekNav
          weekStart={weekStart}
          disabled={weekStart === null}
          onPrev={() => weekStart && goWeek(addDays(weekStart, -7))}
          onNext={() => weekStart && goWeek(addDays(weekStart, 7))}
          onThisWeek={() => goWeek(today ? weekStartOf(today) : null)}
        />
      </div>
    );

    return (
      <>
        {toolbar}
        <CalendarBody
          loading={calQuery.isPending || venueMissing}
          calendar={calendar}
          errorMessage={readErrorMessage(calQuery.error)}
          onRetry={() => void calQuery.refetch()}
          wide={wide}
          today={today}
          day={day}
          serverNow={serverNow}
          onSelectDay={(next) => replaceUrl(calendarHref({ venueId, week: weekStart, day: next }))}
          onOpen={(id) =>
            replaceUrl(
              calendarHref({ venueId, week: weekStart, day: wide ? null : day, bookingId: id }),
            )
          }
        />
      </>
    );
  })();

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
      {heading}
      {body}
      <BookingDetailSheet
        bookingParam={bookingParam}
        headingRef={headingRef}
        onClose={() =>
          replaceUrl(calendarHref({ venueId, week: weekStart, day: wide ? null : dayParam }))
        }
      />
    </div>
  );
}

function WeekNav({
  weekStart,
  disabled,
  onPrev,
  onNext,
  onThisWeek,
}: {
  weekStart: string | null;
  disabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onThisWeek: () => void;
}) {
  return (
    <nav aria-label="Chọn tuần" className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <p className="text-base font-semibold tabular-nums" aria-live="polite">
        <span className="sr-only">Tuần </span>
        {weekStart ? formatWeekRange(weekStart) : " "}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          className={cn(TOUCH_TARGET, "flex-1 sm:flex-none")}
          disabled={disabled}
          onClick={onPrev}
        >
          <ChevronLeft aria-hidden="true" />
          Tuần trước
        </Button>
        <Button
          type="button"
          variant="outline"
          className={cn(TOUCH_TARGET, "flex-1 sm:flex-none")}
          onClick={onThisWeek}
        >
          <CalendarDays aria-hidden="true" />
          Tuần này
        </Button>
        <Button
          type="button"
          variant="outline"
          className={cn(TOUCH_TARGET, "flex-1 sm:flex-none")}
          disabled={disabled}
          onClick={onNext}
        >
          Tuần sau
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

function CalendarSkeleton() {
  return (
    <div className="flex flex-col gap-4" data-testid="calendar-skeleton">
      <Skeleton className="h-5 w-72" />
      <ScheduleSkeleton />
    </div>
  );
}

type BodyProps = {
  loading: boolean;
  calendar: AdminCalendar | undefined;
  errorMessage: string;
  onRetry: () => void;
  wide: boolean;
  today: string | null;
  day: string | null;
  serverNow: number | null;
  onSelectDay: (day: string) => void;
  onOpen: (bookingId: number) => void;
};

/** 4 trạng thái của lịch + cụm không có sân con + tuần trống (design 4.4, AC-05.6). */
function CalendarBody({
  loading,
  calendar,
  errorMessage,
  onRetry,
  wide,
  today,
  day,
  serverNow,
  onSelectDay,
  onOpen,
}: BodyProps) {
  if (loading) return <CalendarSkeleton />;
  if (!calendar || day === null) {
    return (
      <SectionError title={CALENDAR_LOAD_ERROR_TITLE} message={errorMessage} onRetry={onRetry} />
    );
  }
  const summary = <WeekSummary summary={calendar.summary} />;
  if (calendar.courts.length === 0) {
    return (
      <>
        {summary}
        <EmptyState icon={<MapPinOff aria-hidden="true" />} title="Cụm sân này chưa có sân con" />
      </>
    );
  }
  const emptyWeek = calendar.summary.total === 0 && (
    <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
      Tuần này chưa có đơn nào ở cụm này
    </p>
  );
  if (wide) {
    return (
      <>
        {summary}
        {emptyWeek}
        <WeekTable calendar={calendar} today={today} onOpen={onOpen} />
      </>
    );
  }
  return (
    <>
      {summary}
      {emptyWeek}
      <DayStrip
        days={weekDays(calendar.weekStart)}
        selected={day}
        today={today}
        onSelect={onSelectDay}
      />
      <ScheduleGrid
        schedule={toDaySchedule(calendar, day)}
        // Vạch giờ hiện tại chỉ khi ngày đang xem là hôm nay
        serverNow={day === today ? serverNow : null}
        onOpen={onOpen}
      />
    </>
  );
}
