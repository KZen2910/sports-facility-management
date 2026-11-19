"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarX, Search } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { SectionError } from "@/components/feedback/section-error";
import { getErrorMessage } from "@/lib/error-messages";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useMyBookings } from "../api";
import { LIST_ERROR_MESSAGES } from "../errors";
import { myBookingsHref, parseMyBookingsParams, tabHref } from "../search-params";
import type { MyBooking, MyBookingTab } from "../types";
import { useAuthRedirect } from "../use-auth-redirect";
import { useServerNow } from "../use-server-now";
import { BookingCard } from "./booking-card";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { CancelSeriesDialog } from "./cancel-series-dialog";
import { HistoryLink } from "./history-link";
import { MyBookingsSkeleton } from "./my-bookings-skeleton";
import { Pagination } from "./pagination";

// /account/bookings phía trình duyệt (design my-account 4.1): h1, thanh 3 tab trên URL, "N đơn",
// 4 trạng thái (skeleton / lỗi + Thử lại / rỗng theo tab / danh sách + phân trang), hộp huỷ đơn.
// Tab và trang đọc từ URL (lọc mềm); đổi bằng pushState (HistoryLink), Next đồng bộ useSearchParams.

const TABS: ReadonlyArray<{ tab: MyBookingTab; label: string }> = [
  { tab: "upcoming", label: "Sắp tới" },
  { tab: "past", label: "Đã qua" },
  { tab: "cancelled", label: "Đã huỷ" },
];

const EMPTY_TITLE: Record<MyBookingTab, string> = {
  upcoming: "Bạn chưa có đơn sắp tới",
  past: "Chưa có đơn đã qua",
  cancelled: "Chưa có đơn đã huỷ",
};

function MyBookingsHeading({
  headingRef,
}: {
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <h1
      ref={headingRef}
      tabIndex={-1}
      className="text-2xl font-semibold tracking-tight focus-visible:outline-none"
    >
      Đơn của tôi
    </h1>
  );
}

export function MyBookingsPage() {
  const searchParams = useSearchParams();
  const { tab, page } = parseMyBookingsParams(searchParams);
  const query = useMyBookings(tab, page);
  const { data, error, isPending, isError, isPlaceholderData, dataUpdatedAt } = query;
  const serverNow = useServerNow(data?.meta.serverTime, dataUpdatedAt);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [target, setTarget] = useState<MyBooking | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [seriesId, setSeriesId] = useState<number | null>(null);
  const [seriesOpen, setSeriesOpen] = useState(false);

  // Phiên hết khi đang ở trang → đăng nhập lại rồi quay về đúng tab / trang
  const authError = useAuthRedirect(isError ? error : null);

  // Trang vượt số trang: API kẹp về trang cuối, sửa URL cho khớp (không thêm lịch sử, TL-9)
  const actualPage = data && !isPlaceholderData && data.meta.tab === tab ? data.meta.page : null;
  useEffect(() => {
    if (actualPage === null || actualPage === page) return;
    window.history.replaceState(null, "", myBookingsHref({ tab, page: actualPage }));
  }, [actualPage, page, tab]);

  // Nút vừa bấm (chuột hay bàn phím đều đang focus): "Giữ lại" / Esc trả focus về đây
  const rememberOpener = () => {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement ? active : null;
  };

  const openCancel = (booking: MyBooking) => {
    rememberOpener();
    setTarget(booking);
    setDialogOpen(true);
  };

  const openCancelSeries = (recurringId: number) => {
    rememberOpener();
    setSeriesId(recurringId);
    setSeriesOpen(true);
  };

  const total = data && !isPlaceholderData && data.meta.tab === tab ? data.meta.total : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 lg:py-10">
      <MyBookingsHeading headingRef={headingRef} />
      <MyBookingsTabs current={tab} />
      <p className="min-h-5 text-sm text-foreground/75" aria-live="polite">
        {total !== null && `${total} đơn`}
      </p>
      <MyBookingsBody
        tab={tab}
        query={query}
        loading={isPending || authError}
        serverNow={serverNow}
        onCancel={openCancel}
        onCancelSeries={openCancelSeries}
      />
      <CancelBookingDialog
        booking={target}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        returnFocusRef={headingRef}
        openerRef={openerRef}
      />
      <CancelSeriesDialog
        recurringId={seriesId}
        open={seriesOpen}
        onOpenChange={setSeriesOpen}
        returnFocusRef={headingRef}
        openerRef={openerRef}
      />
    </div>
  );
}

type BodyProps = {
  tab: MyBookingTab;
  query: Pick<ReturnType<typeof useMyBookings>, "data" | "error" | "isPlaceholderData" | "refetch">;
  /** Đang tải lần đầu, hoặc phiên hết và đang chuyển /login: giữ skeleton. */
  loading: boolean;
  serverNow: number | null;
  onCancel: (booking: MyBooking) => void;
  onCancelSeries: (recurringId: number) => void;
};

/** 4 trạng thái của danh sách: skeleton / lỗi + Thử lại / rỗng theo tab / danh sách + phân trang. */
export function MyBookingsBody({
  tab,
  query,
  loading,
  serverNow,
  onCancel,
  onCancelSeries,
}: BodyProps) {
  const { data, error, isPlaceholderData, refetch } = query;
  if (loading) return <MyBookingsSkeleton />;
  if (!data) {
    return (
      <SectionError
        title="Không tải được danh sách đơn"
        message={getErrorMessage(error, LIST_ERROR_MESSAGES)}
        onRetry={() => void refetch()}
      />
    );
  }
  if (data.data.length === 0) {
    return (
      <EmptyState
        icon={<CalendarX aria-hidden="true" />}
        title={EMPTY_TITLE[tab]}
        description={
          tab === "upcoming" ? "Tìm sân trống và đặt sân chỉ trong vài bước." : undefined
        }
        action={
          tab === "upcoming" ? (
            <Button asChild className={TOUCH_TARGET}>
              <Link href="/venues">
                <Search aria-hidden="true" />
                Tìm sân
              </Link>
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <div
      aria-busy={isPlaceholderData}
      className={cn("flex flex-col gap-6 transition-opacity", isPlaceholderData && "opacity-60")}
    >
      <ul className="flex flex-col gap-3">
        {data.data.map((booking) => (
          <BookingCard
            key={booking.id}
            booking={booking}
            tab={tab}
            serverNow={serverNow}
            onCancel={onCancel}
            onCancelSeries={onCancelSeries}
          />
        ))}
      </ul>
      <Pagination
        page={data.meta.page}
        totalPages={data.meta.totalPages}
        hrefFor={(p) => myBookingsHref({ tab, page: p })}
      />
    </div>
  );
}

/** Thanh tab: link thật, aria-current="page"; cuộn ngang TRONG hàng ở màn hình hẹp. */
export function MyBookingsTabs({ current }: { current: MyBookingTab }) {
  return (
    <nav aria-label="Loại đơn" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex min-w-max border-b">
        {TABS.map(({ tab, label }) => {
          const active = tab === current;
          return (
            <li key={tab}>
              <HistoryLink
                href={tabHref(tab)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-11 items-center border-b-2 px-4 text-sm font-medium whitespace-nowrap",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-foreground/70 hover:text-foreground",
                )}
              >
                {label}
              </HistoryLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
