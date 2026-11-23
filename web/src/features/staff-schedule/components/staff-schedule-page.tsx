"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { MapPinOff, UserX } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { getErrorMessage } from "@/lib/error-messages";
import { STAFF_VENUES_KEY, useStaffSchedule, useStaffVenues } from "../api";
import {
  SCHEDULE_ERROR_MESSAGES,
  SCHEDULE_LOAD_ERROR_TITLE,
  VENUE_NOT_ASSIGNED_MESSAGE,
  isForbidden,
  isVenueNotFound,
} from "../errors";
import { pageHeading, pickVenue, staffHref } from "../schedule";
import type { StaffBooking, StaffSchedule } from "../types";
import { BookingDetailSheet } from "./booking-detail-sheet";
import { CheckInDialog } from "./check-in-dialog";
import { ScheduleGrid } from "./schedule-grid";
import { ScheduleSkeleton } from "./schedule-skeleton";
import { ScheduleSummary } from "./schedule-summary";
import { VenuePicker } from "./venue-picker";

// /staff phía trình duyệt (design staff-schedule 4.1–4.4): chọn cụm theo ?venue, lịch hôm nay của
// cụm (polling 60 giây), bảng chi tiết đơn + hộp check-in. Quyền thật kiểm ở API mỗi request (BR-01);
// giao diện chỉ phản ứng theo mã lỗi.

type Selected = { booking: StaffBooking; courtName: string };

const findBooking = (schedule: StaffSchedule, id: number): Selected | null => {
  for (const court of schedule.courts) {
    const booking = court.bookings.find((b) => b.id === id);
    if (booking) return { booking, courtName: court.name };
  }
  return null;
};

export function StaffSchedulePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const param = searchParams.getAll("venue");
  const paramKey = param.join("&");

  // --- Chọn cụm (4.1) ---
  const venuesQuery = useStaffVenues();
  // Cụm vừa bị API từ chối (404 VENUE_NOT_FOUND – bị gỡ giữa chừng): bỏ khỏi danh sách đang hiện
  const [rejectedSlug, setRejectedSlug] = useState<string | null>(null);
  const venues = useMemo(
    () => (venuesQuery.data?.data ?? []).filter((v) => v.slug !== rejectedSlug),
    [venuesQuery.data, rejectedSlug],
  );
  const pick = venuesQuery.data ? pickVenue(venues, param) : null;
  const venue = pick?.venue ?? null;
  const slug = venue?.slug ?? null;

  const notifiedParam = useRef<string | null>(null);
  useEffect(() => {
    if (!pick?.denied || !venue) return;
    // ?venue không thuộc cụm được gán (hoặc cụm ngừng không đơn – Q-QA-01): về cụm mặc định + báo
    if (notifiedParam.current !== paramKey) {
      notifiedParam.current = paramKey;
      toast.error(VENUE_NOT_ASSIGNED_MESSAGE);
    }
    router.replace(staffHref(venue.slug), { scroll: false });
  }, [pick?.denied, venue, paramKey, router]);

  // --- Lịch (4.3) ---
  // 404 VENUE_NOT_FOUND (bị gỡ khỏi cụm giữa chừng, AC-02.5): báo, bỏ cụm đó, tải lại danh sách cụm
  const onVenueNotFound = (rejected: string) => {
    // ?venue hiện tại sẽ thành "không thuộc danh sách": đã báo ở đây, effect bên trên không báo lại
    notifiedParam.current = paramKey;
    toast.error(VENUE_NOT_ASSIGNED_MESSAGE);
    setRejectedSlug(rejected);
    void queryClient.invalidateQueries({ queryKey: STAFF_VENUES_KEY });
  };
  const scheduleQuery = useStaffSchedule(slug, onVenueNotFound);
  const { data, error, isError, isFetching, dataUpdatedAt, errorUpdatedAt, refetch } =
    scheduleQuery;
  const schedule = data?.data;
  const serverNow = useServerNow(data?.meta.serverTime, dataUpdatedAt);

  const scheduleError = isError ? error : null;
  const venuesError = venuesQuery.isError ? venuesQuery.error : null;
  const authRedirect = useAuthRedirect(scheduleError ?? venuesError);

  // 403 (vai trò vừa đổi) → tải lại trang để AreaGate hiện "Không có quyền"
  const forbidden = isForbidden(scheduleError) || isForbidden(venuesError);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const venueRejected = slug !== null && isVenueNotFound(scheduleError);

  // --- Bảng chi tiết + hộp check-in ---
  // Bảng gắn với (đơn, cụm, ngày): đổi cụm, sang ngày mới (Q-QA-04) hoặc đơn biến mất khỏi lịch (vừa
  // bị huỷ) thì bảng và hộp tự đóng – suy ra từ dữ liệu, không cần effect.
  const date = schedule?.date;
  const [sheet, setSheet] = useState<{ id: number; slug: string; date: string } | null>(null);
  const [dialogFor, setDialogFor] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<Selected | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const checkInButtonRef = useRef<HTMLButtonElement>(null);

  const live = schedule && sheet ? findBooking(schedule, sheet.id) : null;
  // Giữ bản cuối khi đơn vừa biến mất để nội dung không trống trong lúc bảng đóng
  if (live && (live.booking !== snapshot?.booking || live.courtName !== snapshot.courtName)) {
    setSnapshot(live);
  }
  const selected = live ?? snapshot;
  const sheetOpen = sheet !== null && sheet.slug === slug && sheet.date === date && live !== null;
  const dialogOpen = sheetOpen && dialogFor === sheet.id;

  const openBooking = (id: number) => {
    if (!slug || !date) return;
    setDialogFor(null);
    setSheet({ id, slug, date });
  };
  const closeSheet = () => {
    setDialogFor(null);
    setSheet(null);
  };

  const changeVenue = (next: string) => {
    router.replace(staffHref(next), { scroll: false });
  };

  // Lỗi khi tự làm mới mà vẫn có dữ liệu: giữ lưới cũ + "Không cập nhật được lúc HH:mm" (giờ máy chủ)
  const refreshFailedAt =
    data && isError && errorUpdatedAt > dataUpdatedAt
      ? errorUpdatedAt + (Date.parse(data.meta.serverTime) - dataUpdatedAt)
      : null;

  const heading = (
    <h1
      ref={headingRef}
      tabIndex={-1}
      className="text-2xl font-semibold tracking-tight focus-visible:outline-none"
    >
      {pageHeading(date)}
    </h1>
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
      return (
        <EmptyState
          icon={<UserX aria-hidden="true" />}
          title="Bạn chưa được phân công cụm sân nào. Vui lòng liên hệ Quản lý."
        />
      );
    }
    return (
      <>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <VenuePicker venues={venues} current={venue} onChange={changeVenue} />
        </div>
        <ScheduleBody
          loading={!data && (scheduleQuery.isPending || venueRejected)}
          schedule={schedule}
          errorMessage={getErrorMessage(error, SCHEDULE_ERROR_MESSAGES)}
          updatedAt={data?.meta.serverTime}
          refreshFailedAt={refreshFailedAt}
          refreshing={isFetching}
          onRefresh={() => void refetch()}
          serverNow={serverNow}
          onOpen={openBooking}
        />
      </>
    );
  })();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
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
            onCheckIn={() => sheet && setDialogFor(sheet.id)}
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
            onOpenChange={(next) => setDialogFor(next && sheet ? sheet.id : null)}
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
        <EmptyState
          icon={<MapPinOff aria-hidden="true" />}
          title="Cụm sân này chưa có sân con đang hoạt động"
        />
      </>
    );
  }
  return (
    <>
      {summary}
      <ScheduleGrid schedule={schedule} serverNow={serverNow} onOpen={onOpen} />
    </>
  );
}
