"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, Copy, LandPlot, Plus, Tags, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ErrorState } from "@/components/layout/error-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useVenue, useVenueList } from "@/features/venues/api";
import { EmptyState } from "@/features/venues/components/shared";
import { isApiError } from "@/lib/api";
import { formatOpeningHours } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { usePricing } from "../api";
import { DEFAULT_DAY, type DayOfWeek } from "../days";
import { LOAD_ERROR, PRICING_ERROR_MESSAGES, pricingErrorMessage } from "../errors";
import { pickItem, pricingSearch, readPricingState, type PricingUrlState } from "../nav";
import type { PricingTable } from "../types";
import { CopyCourtsDialog } from "./copy-courts-dialog";
import { CopyDaysDialog } from "./copy-days-dialog";
import { CourtPicker } from "./court-picker";
import { DayEditorDialog } from "./day-editor-dialog";
import { WeekView } from "./week-view";

/** Ô chọn cụm sân lấy tối đa 50 cụm (TL-1). */
const VENUE_PAGE_SIZE = 50;

/** /admin/pricing: chọn cụm + sân con (trên URL), xem và sửa bảng giá 7 ngày (US-01..US-04). */
export function PricingPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = readPricingState(searchParams);

  const navigate = (next: Partial<PricingUrlState>) =>
    router.replace(`${pathname}${pricingSearch({ ...state, ...next })}`, { scroll: false });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 lg:py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Bảng giá</h1>
        <p className="text-sm text-muted-foreground">
          Giá mỗi giờ theo sân con, ngày trong tuần và khung giờ.
        </p>
      </div>
      <PricingContent state={state} navigate={navigate} />
    </div>
  );
}

type ContentProps = {
  state: PricingUrlState;
  navigate: (next: Partial<PricingUrlState>) => void;
};

/** Báo "Không tìm thấy …" một lần cho mỗi mã sai trên URL rồi về mục đầu tiên (TC-135). */
function useFallback(missing: boolean, key: string, message: string, fallback: () => void) {
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!missing || handled.current === key) return;
    handled.current = key;
    toast.error(message);
    fallback();
  });
}

function PricingContent({ state, navigate }: ContentProps) {
  const venues = useVenueList({ q: "", status: "all", page: 1, pageSize: VENUE_PAGE_SIZE });
  const list = venues.data?.data ?? [];
  const total = venues.data?.meta.total ?? 0;

  // Cụm trên URL có thể nằm ngoài 50 cụm đầu (TL-1): khi đó vẫn tin URL, chi tiết cụm sẽ kiểm.
  const picked = pickItem(list, state.venueId);
  const trustUrl = state.venueId !== null && picked.missing && total > list.length;
  const venueId = trustUrl ? (state.venueId ?? undefined) : picked.item?.id;
  const venueMissing = venues.isSuccess && picked.missing && !trustUrl && list.length > 0;

  const venue = useVenue(venueId ?? 0, venueId !== undefined);
  const venueNotFound =
    venue.isError &&
    isApiError(venue.error) &&
    (venue.error.code === "VENUE_NOT_FOUND" || venue.error.code === "BAD_REQUEST");

  useFallback(
    venueMissing || venueNotFound,
    `venue-${state.venueId}`,
    PRICING_ERROR_MESSAGES.VENUE_NOT_FOUND ?? "",
    () => navigate({ venueId: null, courtId: null }),
  );

  const courts = venue.data?.courts;
  const court = courts ? pickItem(courts, state.courtId) : undefined;
  useFallback(
    !!court?.missing && courts !== undefined && courts.length > 0,
    `court-${state.courtId}`,
    PRICING_ERROR_MESSAGES.COURT_NOT_FOUND ?? "",
    () => navigate({ courtId: court?.item?.id ?? null }),
  );

  if (venues.isPending) return <PageSkeleton />;
  if (venues.isError) {
    return (
      <ErrorState
        headingLevel="h2"
        title={LOAD_ERROR}
        message={pricingErrorMessage(venues.error, "load")}
        onRetry={() => void venues.refetch()}
      />
    );
  }
  if (list.length === 0) {
    return (
      <EmptyState
        icon={<Building2 aria-hidden="true" />}
        title="Chưa có cụm sân nào"
        description="Thêm cụm sân và sân con trước khi đặt bảng giá."
        action={
          <Button asChild className={TOUCH_TARGET}>
            <Link href="/admin/venues">Đến trang cụm sân</Link>
          </Button>
        }
      />
    );
  }

  const pickerVenues =
    trustUrl && venue.data && !list.some((v) => v.id === venue.data.id)
      ? [...list, venue.data]
      : list;

  let body;
  if (venue.isPending) {
    body = <WeekSkeleton />;
  } else if (venue.isError) {
    body = venueNotFound ? (
      <WeekSkeleton />
    ) : (
      <ErrorState
        headingLevel="h2"
        title={LOAD_ERROR}
        message={pricingErrorMessage(venue.error, "load")}
        onRetry={() => void venue.refetch()}
      />
    );
  } else if (venue.data.courts.length === 0) {
    body = (
      <EmptyState
        icon={<LandPlot aria-hidden="true" />}
        title="Cụm sân chưa có sân con"
        description="Thêm sân con cho cụm sân này rồi quay lại đặt bảng giá."
        action={
          <Button asChild className={TOUCH_TARGET}>
            <Link href={`/admin/venues/${venue.data.id}`}>Thêm sân con</Link>
          </Button>
        }
      />
    );
  } else if (court?.item && !court.missing) {
    body = (
      <PricingTableView
        key={court.item.id}
        courtId={court.item.id}
        day={state.day}
        onDayChange={(day) => navigate({ day })}
      />
    );
  } else {
    body = <WeekSkeleton />;
  }

  return (
    <div className="flex flex-col gap-6">
      <CourtPicker
        venues={pickerVenues}
        venueId={venueId}
        onVenueChange={(id) => navigate({ venueId: id, courtId: null })}
        courts={courts}
        courtId={court?.item?.id}
        onCourtChange={(id) => navigate({ venueId, courtId: id })}
      />
      {body}
    </div>
  );
}

type DialogState =
  | { kind: "edit"; day: DayOfWeek }
  | { kind: "copy-days"; day: DayOfWeek }
  | { kind: "copy-courts" }
  | null;

function PricingTableView({
  courtId,
  day,
  onDayChange,
}: {
  courtId: number;
  day: DayOfWeek;
  onDayChange: (day: DayOfWeek) => void;
}) {
  const pricing = usePricing(courtId);
  const [dialog, setDialog] = useState<DialogState>(null);

  if (pricing.isPending) return <WeekSkeleton />;
  if (pricing.isError) {
    return (
      <ErrorState
        headingLevel="h2"
        title={LOAD_ERROR}
        message={pricingErrorMessage(pricing.error, "load")}
        onRetry={() => void pricing.refetch()}
      />
    );
  }

  const table = pricing.data;
  const { court } = table;
  const hasRules = table.days.some((d) => d.rules.length > 0);
  const close = () => setDialog(null);

  return (
    <section aria-labelledby="pricing-court-title" className="flex flex-col gap-4">
      <PricingHeader
        table={table}
        hasRules={hasRules}
        onCopyCourts={() => setDialog({ kind: "copy-courts" })}
      />

      {hasRules ? (
        <WeekView
          days={table.days}
          day={day}
          onDayChange={onDayChange}
          onEdit={(d) => setDialog({ kind: "edit", day: d })}
          onCopy={(d) => setDialog({ kind: "copy-days", day: d })}
        />
      ) : (
        <EmptyState
          icon={<Tags aria-hidden="true" />}
          title="Sân con chưa có bảng giá"
          description="Thêm các khung giờ và giá cho từng ngày. Sau đó có thể áp dụng nhanh cho ngày khác."
          action={
            <Button
              className={TOUCH_TARGET}
              onClick={() => setDialog({ kind: "edit", day: DEFAULT_DAY })}
            >
              <Plus aria-hidden="true" />
              Thêm khung giá
            </Button>
          }
        />
      )}

      {dialog?.kind === "edit" && (
        <DayEditorDialog
          courtId={court.id}
          courtName={court.name}
          venue={court.venue}
          dayOfWeek={dialog.day}
          day={table.days.find((d) => d.dayOfWeek === dialog.day)}
          onClose={close}
        />
      )}
      {dialog?.kind === "copy-days" && (
        <CopyDaysDialog courtId={court.id} fromDay={dialog.day} days={table.days} onClose={close} />
      )}
      {dialog?.kind === "copy-courts" && (
        <CopyCourtsDialog courtId={court.id} courtName={court.name} onClose={close} />
      )}
    </section>
  );
}

function PricingHeader({
  table,
  hasRules,
  onCopyCourts,
}: {
  table: PricingTable;
  hasRules: boolean;
  onCopyCourts: () => void;
}) {
  const { court } = table;
  const inactive = [
    !court.isActive ? "Sân con" : null,
    !court.venue.isActive ? "Cụm sân" : null,
    !court.sport.isActive ? "Môn" : null,
  ].filter((x): x is string => x !== null);

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="pricing-court-title" className="text-lg font-semibold break-words">
          {court.name}
        </h2>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">{court.sport.name}</Badge>
          <span>{court.venue.name}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          Giờ mở cửa {formatOpeningHours(court.venue.openTime, court.venue.closeTime)}
        </p>
        {!court.bookable && (
          <p
            role="status"
            className="mt-1 flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-200"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Sân đang ngừng nhận đơn
              {inactive.length > 0 ? ` (${inactive.join(", ")} ngừng hoạt động)` : ""}. Vẫn sửa được
              giá.
            </span>
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        <Button
          variant="outline"
          className={cn(TOUCH_TARGET, "w-full sm:w-auto")}
          onClick={onCopyCourts}
          disabled={!hasRules}
          aria-describedby={hasRules ? undefined : "copy-courts-hint"}
        >
          <Copy aria-hidden="true" />
          Sao chép sang sân khác
        </Button>
        {!hasRules && (
          <p id="copy-courts-hint" className="text-xs text-muted-foreground">
            Sân con chưa có bảng giá để sao chép
          </p>
        )}
      </div>
    </div>
  );
}

function WeekSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">Đang tải bảng giá</span>
      <Skeleton className="h-24 w-full rounded-lg" />
      <Skeleton className="h-11 w-full lg:hidden" />
      <div className="grid gap-4 lg:grid-cols-4">
        {Array.from({ length: 7 }, (_, i) => (
          <div
            key={i}
            className={cn("flex flex-col gap-3 rounded-lg border p-4", i > 0 && "hidden lg:flex")}
          >
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-11 w-full lg:h-9" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2" role="status">
        <span className="sr-only">Đang tải danh sách cụm sân</span>
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-11 w-full lg:h-9" />
          </div>
        ))}
      </div>
      <WeekSkeleton />
    </div>
  );
}
