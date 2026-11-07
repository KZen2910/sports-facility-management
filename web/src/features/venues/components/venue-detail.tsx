"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, MapPinOff, Power, PowerOff, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ErrorState } from "@/components/layout/error-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-messages";
import { formatOpeningHours } from "@/lib/format";
import { useSetVenueStatus, useVenue } from "../api";
import { LOAD_ERROR, VENUE_ERROR_MESSAGES } from "../errors";
import type { VenueDetail as Venue } from "../types";
import { CourtList } from "./court-list";
import { ConfirmDialog, StatusBadge, TOUCH_BUTTON } from "./shared";
import { VenueForm } from "./venue-form";

const BACK_LINK_CLASS =
  "flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** /admin/venues/[id]: thông tin cụm sân, ngừng hoạt động / mở lại, sân con (US-03..US-05). */
export function VenueDetailView({ id }: { id: number | null }) {
  if (id === null) return <VenueNotFound />;
  return <VenueDetailLoader id={id} />;
}

function VenueDetailLoader({ id }: { id: number }) {
  const query = useVenue(id);

  if (query.isPending) return <VenueDetailSkeleton />;
  if (query.isError) {
    const error = query.error;
    if (isApiError(error) && (error.code === "VENUE_NOT_FOUND" || error.code === "BAD_REQUEST")) {
      return <VenueNotFound />;
    }
    return (
      <ErrorState
        title={LOAD_ERROR.venue}
        message={getErrorMessage(error, VENUE_ERROR_MESSAGES)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <VenueDetailContent
      venue={query.data}
      refresh={() => query.refetch()}
      refreshing={query.isFetching}
    />
  );
}

function VenueDetailContent({
  venue,
  refresh,
  refreshing,
}: {
  venue: Venue;
  refresh: () => Promise<unknown>;
  refreshing: boolean;
}) {
  const setStatus = useSetVenueStatus(venue.id);
  const [statusOpen, setStatusOpen] = useState(false);

  // Tải lại trước khi hiện số đơn sắp tới để luôn là số mới nhất (TL-4, Q-QA-10)
  const openStatus = () => {
    setStatusOpen(true);
    void refresh();
  };

  const confirmStatus = () => {
    const isActive = !venue.isActive;
    setStatus.mutate(isActive, {
      onSuccess: (result) => {
        if (isActive) toast.success("Đã mở lại cụm sân");
        else
          toast.success(
            "Đã ngừng hoạt động cụm sân",
            result.upcomingBookingCount > 0
              ? { description: `${result.upcomingBookingCount} đơn sắp tới vẫn giữ nguyên` }
              : undefined,
          );
        setStatusOpen(false);
      },
      onError: (error) => toast.error(getErrorMessage(error, VENUE_ERROR_MESSAGES)),
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 lg:py-8">
      <div className="flex flex-col gap-3">
        <Link href="/admin/venues" className={BACK_LINK_CLASS}>
          <ChevronLeft className="size-4" aria-hidden="true" />
          Danh sách cụm sân
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight break-words">{venue.name}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <StatusBadge active={venue.isActive} />
              <span>Giờ mở cửa {formatOpeningHours(venue.openTime, venue.closeTime)}</span>
              <span>· {venue.upcomingBookingCount} đơn sắp tới</span>
            </p>
          </div>
          <Button
            variant={venue.isActive ? "destructive" : "default"}
            className={`${TOUCH_BUTTON} shrink-0`}
            onClick={openStatus}
          >
            {venue.isActive ? <PowerOff aria-hidden="true" /> : <Power aria-hidden="true" />}
            {venue.isActive ? "Ngừng hoạt động" : "Mở lại"}
          </Button>
        </div>
      </div>

      {!venue.isActive && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>Cụm sân đang ngừng hoạt động – các sân con không nhận đơn mới.</p>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Thông tin cụm sân</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <VenueForm key={venue.id} venue={venue} />
        </CardContent>
      </Card>

      <CourtList venue={venue} refresh={refresh} refreshing={refreshing} />

      <ConfirmDialog
        open={statusOpen}
        onOpenChange={setStatusOpen}
        title={venue.isActive ? "Ngừng hoạt động cụm sân?" : "Mở lại cụm sân?"}
        description={
          venue.isActive ? (
            <>
              <p className="font-medium text-foreground" aria-live="polite">
                {refreshing
                  ? "Đang kiểm tra số đơn sắp tới..."
                  : venue.upcomingBookingCount > 0
                    ? `Cụm sân còn ${venue.upcomingBookingCount} đơn sắp tới. Các đơn này vẫn giữ nguyên.`
                    : "Cụm sân không có đơn sắp tới."}
              </p>
              <p>
                Khách sẽ không thấy cụm sân trên trang công khai và không đặt mới được ở mọi sân
                con.
              </p>
            </>
          ) : (
            <p>
              Cụm sân hiện lại trên trang công khai. Các sân con giữ nguyên trạng thái riêng của
              chúng.
            </p>
          )
        }
        confirmLabel={venue.isActive ? "Ngừng hoạt động" : "Mở lại"}
        destructive={venue.isActive}
        loading={venue.isActive && refreshing}
        pending={setStatus.isPending}
        onConfirm={confirmStatus}
      />
    </div>
  );
}

function VenueNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <MapPinOff className="size-12 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-xl font-semibold">Không tìm thấy cụm sân</h1>
      <p className="text-sm text-muted-foreground">
        Cụm sân không tồn tại hoặc đường dẫn không đúng.
      </p>
      <Button asChild className={TOUCH_BUTTON}>
        <Link href="/admin/venues">Về danh sách cụm sân</Link>
      </Button>
    </div>
  );
}

function VenueDetailSkeleton() {
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 lg:py-8"
    >
      <span className="sr-only">Đang tải thông tin cụm sân</span>
      <Skeleton className="h-4 w-36" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-56 max-w-full" />
      </div>
      <div className="flex flex-col gap-5 rounded-xl border p-4">
        <Skeleton className="h-5 w-40" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
      </div>
      <div className="flex flex-col divide-y rounded-lg border">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 p-4">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
