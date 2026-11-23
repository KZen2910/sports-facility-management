"use client";

import { useRef } from "react";
import Link from "next/link";
import { MapPinOff, Store } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ScheduleGrid } from "@/features/staff-schedule/components/schedule-grid";
import { ScheduleSkeleton } from "@/features/staff-schedule/components/schedule-skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { TOUCH_TARGET } from "@/lib/touch";
import { toDaySchedule, weekDays } from "../calendar";
import { CALENDAR_LOAD_ERROR_TITLE, readErrorMessage } from "../errors";
import type { AdminCalendar } from "../types";
import { useCalendarUrlState } from "../use-calendar-url-state";
import { BookingDetailSheet } from "./booking-detail-sheet";
import { CalendarToolbar } from "./calendar-toolbar";
import { DayStrip } from "./day-strip";
import { WeekSummary } from "./week-summary";
import { WeekTable } from "./week-table";

// /admin/calendar phía trình duyệt (design 4.2, US-05). Trạng thái URL, dữ liệu và điều hướng nằm
// trong useCalendarUrlState; trang chỉ ghép giao diện: h1, hàng công cụ (cụm, tuần), 4 trạng thái,
// ≥ 1024px bảng tuần; < 1024px dải ngày + ScheduleGrid của /staff (dùng lại nguyên), bảng chi tiết.

export function AdminCalendarPage() {
  const wide = useMediaQuery("(min-width: 1024px)");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const state = useCalendarUrlState({ wide });
  const { venuesQuery, venues, venueId, calQuery, calendar, nav } = state;

  const body = (() => {
    if (venuesQuery.isPending || state.blocked) return <CalendarSkeleton />;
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
    return (
      <>
        <CalendarToolbar
          venues={venues}
          venueId={venueId}
          calendar={calendar}
          weekStart={state.weekStart}
          onSelectVenue={nav.selectVenue}
          onPrevWeek={nav.prevWeek}
          onThisWeek={nav.thisWeek}
          onNextWeek={nav.nextWeek}
        />
        <CalendarBody
          loading={calQuery.isPending || state.switchingVenue}
          calendar={calendar}
          errorMessage={readErrorMessage(calQuery.error)}
          onRetry={() => void calQuery.refetch()}
          wide={wide}
          today={state.today}
          day={state.day}
          serverNow={state.serverNow}
          onSelectDay={nav.selectDay}
          onOpen={nav.openBooking}
        />
      </>
    );
  })();

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-semibold tracking-tight focus-visible:outline-none"
      >
        Lịch tổng
      </h1>
      {body}
      <BookingDetailSheet
        bookingParam={state.bookingParam}
        headingRef={headingRef}
        onClose={nav.closeBooking}
      />
    </div>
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
