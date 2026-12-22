"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ScanLine } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { applyPendingToSchedule } from "@/features/booking-status/pending";
import { usePendingStatus } from "@/features/booking-status/use-pending-status";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { getErrorMessage } from "@/lib/error-messages";
import { TOUCH_TARGET } from "@/lib/touch";
import { useStaffSchedule } from "../api";
import { SCHEDULE_ERROR_MESSAGES, SCHEDULE_LOAD_ERROR_TITLE, isForbidden } from "../errors";
import { pageHeading, staffHref } from "../schedule";
import type { StaffSchedule } from "../types";
import { useBookingSheet } from "../use-booking-sheet";
import { useDeepLinkedBooking } from "../use-deep-linked-booking";
import { useVenueSelection } from "../use-venue-selection";
import { BookingDetailSheet } from "./booking-detail-sheet";
import { CheckInDialog } from "./check-in-dialog";
import { CustomerSearch } from "./customer-search";
import { ScheduleGrid } from "./schedule-grid";
import { ScheduleSkeleton } from "./schedule-skeleton";
import { ScheduleSummary } from "./schedule-summary";
import { VenuePicker } from "./venue-picker";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// /staff phía trình duyệt (design staff-schedule 4.1–4.4): chọn cụm theo ?venue (useVenueSelection),
// lịch hôm nay của cụm (polling 60 giây), bảng chi tiết đơn + hộp check-in (useBookingSheet). Quyền
// thật kiểm ở API mỗi request (BR-01); giao diện chỉ phản ứng theo mã lỗi.

export function StaffSchedulePage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // --- Chọn cụm (4.1) ---
  const { venuesQuery, venues, venue, slug, onVenueNotFound, isRejected, changeVenue } =
    useVenueSelection(searchParams.getAll("venue"));

  // --- Lịch (4.3) ---
  const scheduleQuery = useStaffSchedule(slug, onVenueNotFound);
  const { data, error, isError, isFetching, dataUpdatedAt, errorUpdatedAt, refetch } =
    scheduleQuery;
  // Lớp phủ lạc quan phủ TRÊN dữ liệu mới nhất: lần tự làm mới 60 giây không ghi đè check-in đang chờ
  // (AC-04.5); xong hoặc lỗi thì lớp phủ biến mất, hiện đúng dữ liệu máy chủ (BR-11).
  const pending = usePendingStatus();
  const rawSchedule = data?.data;
  const schedule = useMemo(
    () => (rawSchedule ? applyPendingToSchedule(rawSchedule, pending) : undefined),
    [rawSchedule, pending],
  );
  const serverNow = useServerNow(data?.meta.serverTime, dataUpdatedAt);

  const scheduleError = isError ? error : null;
  const venuesError = venuesQuery.isError ? venuesQuery.error : null;
  const authRedirect = useAuthRedirect(scheduleError ?? venuesError);

  // 403 (vai trò vừa đổi) → tải lại trang để AreaGate hiện "Không có quyền"
  const forbidden = isForbidden(scheduleError) || isForbidden(venuesError);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  // --- Bảng chi tiết + hộp check-in ---
  const { selected, sheetOpen, dialogOpen, openBooking, openCheckIn, closeSheet, setDialogOpen } =
    useBookingSheet(schedule, slug);
  // Đích của Tìm nhanh: ?bookingId= → cuộn tới đơn + mở bảng chi tiết, rồi bỏ tham số khỏi URL
  useDeepLinkedBooking({
    param: searchParams.get("bookingId"),
    slug,
    schedule,
    isFetching,
    open: openBooking,
    clearParam: () => {
      if (slug) router.replace(staffHref(slug), { scroll: false });
    },
  });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const checkInButtonRef = useRef<HTMLButtonElement>(null);

  // Lỗi khi tự làm mới mà vẫn có dữ liệu: giữ lưới cũ + "Không cập nhật được lúc HH:mm" (giờ máy chủ)
  const refreshFailedAt =
    data && isError && errorUpdatedAt > dataUpdatedAt
      ? errorUpdatedAt + (Date.parse(data.meta.serverTime) - dataUpdatedAt)
      : null;

  const heading = (
    <PageHeader
      season
      frame="head-staff"
      headingRef={headingRef}
      title={pageHeading(schedule?.date)}
      actions={
        <Button asChild className={TOUCH_TARGET}>
          <Link href="/staff/scan" {...tourAttr("staff-scan-link")}>
            <ScanLine aria-hidden="true" />
            Quét mã
          </Link>
        </Button>
      }
    />
  );

  const body = (() => {
    if (venuesQuery.isPending || authRedirect || forbidden) {
      return <ScheduleSkeleton withPicker />;
    }
    if (!venuesQuery.data) {
      return (
        <SectionError
          title={SCHEDULE_LOAD_ERROR_TITLE}
          message={getErrorMessage(venuesQuery.error)}
          onRetry={() => void venuesQuery.refetch()}
        />
      );
    }
    if (!venue) {
      return <EmptyState title="Bạn chưa được phân công cụm sân nào. Vui lòng liên hệ Quản lý." />;
    }
    return (
      <>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <VenuePicker venues={venues} current={venue} onChange={changeVenue} />
        </div>
        <ScheduleBody
          loading={!data && (scheduleQuery.isPending || isRejected(scheduleError))}
          schedule={schedule}
          errorMessage={getErrorMessage(error, SCHEDULE_ERROR_MESSAGES)}
          updatedAt={data?.meta.serverTime}
          refreshFailedAt={refreshFailedAt}
          refreshing={isFetching}
          onRefresh={() => void refetch()}
          serverNow={serverNow}
          onOpen={openBooking}
          onCheckIn={openCheckIn}
        />
      </>
    );
  })();

  return (
    <div
      className={`mx-auto flex w-full max-w-[1920px] flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}
    >
      {heading}
      {body}
      {slug && schedule && (
        <>
          <BookingDetailSheet
            booking={selected?.booking ?? null}
            courtName={selected?.courtName ?? ""}
            date={schedule.date}
            open={sheetOpen}
            onOpenChange={(next) => !next && closeSheet()}
            serverNow={serverNow}
            onCheckIn={() => setDialogOpen(true)}
            checkInButtonRef={checkInButtonRef}
            onCloseAutoFocus={(event) => {
              // Esc / đóng → focus về đúng khối đơn đã mở (TL-11); khối biến mất → tiêu đề trang
              const block =
                selected === null
                  ? null
                  : document.querySelector<HTMLElement>(
                      `[data-booking-id="${selected.booking.id}"]`,
                    );
              const target = block ?? headingRef.current;
              if (target) {
                event.preventDefault();
                target.focus({ preventScroll: block === null });
              }
            }}
          />
          <CheckInDialog
            booking={selected?.booking ?? null}
            courtName={selected?.courtName ?? ""}
            slug={slug}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            onCloseSheet={closeSheet}
            returnFocus={() => {
              // Nút "Check-in" biến mất sau khi thành công → focus về khung bảng chi tiết
              const button = checkInButtonRef.current;
              if (button?.isConnected && !button.disabled) return button;
              return document.querySelector<HTMLElement>('[data-slot="sheet-content"]');
            }}
          />
        </>
      )}
    </div>
  );
}

type BodyProps = {
  loading: boolean;
  schedule: StaffSchedule | undefined;
  errorMessage: string;
  updatedAt: string | undefined;
  refreshFailedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
  serverNow: number | null;
  onOpen: (id: number) => void;
  /** Mở hộp check-in của một đơn (nút "Check-in" trong kết quả tìm khách). */
  onCheckIn?: (id: number) => void;
};

/** 4 trạng thái của lịch + "không có sân con" (4.4). */
export function ScheduleBody({
  loading,
  schedule,
  errorMessage,
  updatedAt,
  refreshFailedAt,
  refreshing,
  onRefresh,
  serverNow,
  onOpen,
  onCheckIn = onOpen,
}: BodyProps) {
  if (loading) return <ScheduleSkeleton />;
  if (!schedule || updatedAt === undefined) {
    return (
      <SectionError title={SCHEDULE_LOAD_ERROR_TITLE} message={errorMessage} onRetry={onRefresh} />
    );
  }
  const summary = (
    <ScheduleSummary
      summary={schedule.summary}
      updatedAt={updatedAt}
      refreshFailedAt={refreshFailedAt}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
  if (schedule.courts.length === 0) {
    return (
      <>
        {summary}
        <EmptyState title="Cụm sân này chưa có sân con đang hoạt động" />
      </>
    );
  }
  return (
    <>
      {summary}
      <CustomerSearch
        key={schedule.venue.slug}
        schedule={schedule}
        serverNow={serverNow}
        onOpen={onOpen}
        onCheckIn={onCheckIn}
      />
      <ScheduleGrid schedule={schedule} serverNow={serverNow} onOpen={onOpen} />
    </>
  );
}
