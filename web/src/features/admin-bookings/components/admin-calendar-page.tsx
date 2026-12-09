"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { useRef } from "react";
import Link from "next/link";
import type { QueryKey } from "@tanstack/react-query";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ScheduleGrid } from "@/features/staff-schedule/components/schedule-grid";
import { ScheduleSkeleton } from "@/features/staff-schedule/components/schedule-skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { TOUCH_TARGET } from "@/lib/touch";
import { toDaySchedule, weekDays } from "../calendar";
import { MOVED_LABEL } from "../move";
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
          calendarKey={state.calendarKey}
          onSelectDay={nav.selectDay}
          onOpen={nav.openBooking}
        />
      </>
    );
  })();

  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader headingRef={headingRef} title="Lịch tổng" />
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
  calendarKey: QueryKey;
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
  calendarKey,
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
        <EmptyState
          title="Cụm sân này chưa có sân con"
          description="Thêm sân con ở trang quản lý cụm sân để xem lịch."
          action={
            <Button asChild variant="outline" className={TOUCH_TARGET}>
              <Link href="/admin/venues">Quản lý cụm sân</Link>
            </Button>
          }
        />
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
        <WeekTable
          calendar={calendar}
          today={today}
          onOpen={onOpen}
          calendarKey={calendarKey}
          now={serverNow}
        />
      </>
    );
  }
  const schedule = toDaySchedule(calendar, day);
  const movedIds = new Set(
    calendar.courts.flatMap((court) => court.bookings.filter((b) => b.moved).map((b) => b.id)),
  );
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
        schedule={schedule}
        // Vạch giờ hiện tại chỉ khi ngày đang xem là hôm nay
        serverNow={day === today ? serverNow : null}
        onOpen={onOpen}
        // Nhãn "Đã dời" ở mọi cỡ màn hình (BR-02, design 4.4): lưới ngày dùng chung với /staff
        extraLabel={(booking) => (movedIds.has(booking.id) ? MOVED_LABEL : null)}
      />
    </>
  );
}
