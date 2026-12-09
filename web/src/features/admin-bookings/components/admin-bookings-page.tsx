"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Filter, Repeat, UserRound, X } from "lucide-react";
import { ActiveFilterChips } from "@/components/filters/active-filter-chips";
import { DensityToggle } from "@/components/data-table/density-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ExportButton, EXPORT_BLOCKED_HINT } from "@/features/excel-export/export-button";
import { useExcelExport } from "@/features/excel-export/use-excel-export";
import type { ExportFilters } from "@/features/excel-export/download";
import { tourAttr } from "@/features/guided-tours/tour-attr";
import { applyPendingToAdminList } from "@/features/booking-status/pending";
import { usePendingStatus } from "@/features/booking-status/use-pending-status";
import { Pagination } from "@/features/my-bookings/components/pagination";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useVenue } from "@/features/venues/api";
import { formatDateString } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useAdminBookings } from "../api";
import { LIST_LOAD_ERROR_TITLE, isForbidden, readErrorMessage } from "../errors";
import {
  activeFilterCount,
  adminBookingsHref,
  hasFilters,
  isSort,
  parseAdminBookingsParams,
  readBookingId,
  withFilters,
  withSort,
  type AdminBookingsParams,
} from "../search-params";
import {
  bookingFilterChips,
  withoutBookingFilter,
  withoutBookingFilters,
  type BookingChipKey,
} from "../filter-chips";
import type { AdminBookingSort, AdminBookingsResponse } from "../types";
import { BookingDetailSheet } from "./booking-detail-sheet";
import { BookingFilterForm, type BookingFilters } from "./booking-filter-form";
import { BookingList, BookingListSkeleton } from "./booking-list";

// /admin/bookings phía trình duyệt (design 4.1, 4.4, US-01..US-04). URL là nguồn trạng thái
// (lọc mềm); đổi bộ lọc / sắp xếp / trang ghi URL bằng history.pushState (Next đồng bộ
// useSearchParams, Back quay lại bộ lọc trước, server không render lại trang force-dynamic – cùng
// cách my-bookings); mở / đóng chi tiết chỉ đổi `bookingId` bằng replaceState. Quyền thật kiểm ở
// API mỗi request (BR-01): 401 → /login?next=<URL hiện tại>, 403 → refresh để AreaGate hiện
// "Không có quyền".

export const PAGE_TITLE = "Đơn đặt sân";

const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

const SORT_OPTIONS: ReadonlyArray<{ value: AdminBookingSort; label: string }> = [
  { value: "start_asc", label: "Giờ bắt đầu ↑ (sớm trước)" },
  { value: "start_desc", label: "Giờ bắt đầu ↓ (muộn trước)" },
];

export function AdminBookingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = parseAdminBookingsParams(searchParams);
  const bookingParam = readBookingId(searchParams);
  const wide = useMediaQuery("(min-width: 1024px)");

  // Một instance cho cả hai chỗ đặt nút (điện thoại / máy tính): đổi bố cục qua 1024px khi đang
  // xuất không huỷ file; hook chỉ huỷ khi rời trang.
  const exporter = useExcelExport();
  const query = useAdminBookings(params);
  const pending = usePendingStatus();
  const { data: rawData, error, isError, isPending, isPlaceholderData, refetch } = query;
  // Lớp phủ lạc quan: đơn đang huỷ / hoàn tác đổi trạng thái; khi lọc theo trạng thái, đơn không còn
  // khớp bộ lọc bị ẩn và tổng số trừ theo (T-5). Lỗi thì lớp phủ biến mất, đơn hiện lại.
  const data = useMemo(
    () => (rawData ? applyPendingToAdminList(rawData, params.status, pending) : undefined),
    [rawData, params.status, pending],
  );
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isForbidden(isError ? error : null);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sortId = useId();

  const applyFilters = (filters: BookingFilters) => {
    setFiltersOpen(false);
    pushUrl(adminBookingsHref(withFilters(params, filters)));
  };
  const clearFilters = () => {
    setFiltersOpen(false);
    pushUrl(adminBookingsHref({ sort: params.sort, page: 1 }));
  };

  // Tên cụm / sân cho chip: dùng lại cache của form lọc (cùng khoá truy vấn), chưa có thì "#id"
  const chipVenue = useVenue(params.venueId ?? 0, params.venueId !== undefined);
  const chips = bookingFilterChips(params, {
    venueName: chipVenue.data?.name,
    courtName: chipVenue.data?.courts.find((c) => c.id === params.courtId)?.name,
  });
  const filterCount = activeFilterCount(params);
  // Nút Xuất Excel dùng đúng bộ lọc đang áp dụng; khoảng ngày lấy từ meta của danh sách (đã điền mặc
  // định). Lọc theo mã đơn / chuỗi / khách không có khoảng ngày → khoá kèm gợi ý (design 4.2, TL-2).
  const exportBlocked =
    params.id !== undefined || params.recurringId !== undefined || params.customerId !== undefined;
  const exportFilters = exportFiltersOf(
    params,
    isPlaceholderData ? undefined : data,
    exportBlocked,
  );
  const exportButton = (
    <ExportButton
      exporter={exporter}
      filters={exportFilters}
      blockedHint={exportBlocked ? EXPORT_BLOCKED_HINT : null}
    />
  );
  // Form dựng lại khi bộ lọc trên URL đổi (Back / Forward, "Bỏ lọc chuỗi") để ô hiện đúng giá trị
  const formKey = adminBookingsHref({ ...params, sort: "start_asc", page: 1 });
  const formProps = {
    params,
    onApply: applyFilters,
    onClear: clearFilters,
  };

  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader headingRef={headingRef} title={PAGE_TITLE} />

      {wide ? (
        <BookingFilterForm key={formKey} layout="inline" {...formProps} />
      ) : (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <Button
              type="button"
              variant="outline"
              className={cn(TOUCH_TARGET, "w-fit")}
              aria-haspopup="dialog"
              onClick={() => setFiltersOpen(true)}
              {...tourAttr("bookings-filter-button")}
            >
              <Filter aria-hidden="true" />
              Bộ lọc
              {filterCount > 0 && (
                <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">
                  <span className="sr-only">, đang bật </span>
                  {filterCount}
                </span>
              )}
            </Button>
            {exportButton}
          </div>
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto">
              <SheetHeader className="pr-14">
                <SheetTitle className="text-lg font-semibold">Bộ lọc</SheetTitle>
                <SheetDescription>Lọc đơn theo ngày, cụm sân, trạng thái, khách</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-4">
                <BookingFilterForm key={formKey} layout="sheet" {...formProps} />
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}

      <ActiveFilterChips
        chips={chips}
        onRemove={(key) =>
          pushUrl(adminBookingsHref(withoutBookingFilter(params, key as BookingChipKey)))
        }
        onClearAll={() => pushUrl(adminBookingsHref(withoutBookingFilters(params)))}
      />

      {params.recurringId !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100">
          <span className="inline-flex items-center gap-2">
            <Repeat className="size-4 shrink-0" aria-hidden="true" />
            Đang xem các buổi của chuỗi định kỳ #{params.recurringId}
          </span>
          <Button
            type="button"
            variant="ghost"
            className={TOUCH_TARGET}
            onClick={() =>
              pushUrl(adminBookingsHref(withFilters(params, { ...params, recurringId: undefined })))
            }
          >
            <X aria-hidden="true" />
            Bỏ lọc chuỗi
          </Button>
        </div>
      )}

      {params.customerId !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100">
          <span className="inline-flex items-center gap-2">
            <UserRound className="size-4 shrink-0" aria-hidden="true" />
            {customerChipLabel(params.customerId, data)}
          </span>
          <Button
            type="button"
            variant="ghost"
            className={TOUCH_TARGET}
            onClick={() =>
              pushUrl(adminBookingsHref(withFilters(params, { ...params, customerId: undefined })))
            }
          >
            <X aria-hidden="true" />
            Bỏ lọc khách
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="min-h-5 text-sm text-foreground/75" aria-live="polite">
          {data && !isPlaceholderData && summaryLine(data)}
        </p>
        {wide ? (
          // Từ 1024px bảng có tiêu đề cột bấm để sắp (wave5 2.2) nên bỏ ô chọn trùng
          <div className="flex items-start gap-3">
            {exportButton}
            <DensityToggle />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <label htmlFor={sortId} className="text-sm font-medium">
              Sắp xếp
            </label>
            <select
              id={sortId}
              value={params.sort}
              onChange={(event) => {
                const sort = event.target.value;
                if (isSort(sort)) pushUrl(adminBookingsHref(withSort(params, sort)));
              }}
              className="h-11 rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:h-9"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <ListBody
        params={params}
        wide={wide}
        loading={isPending || authRedirect || forbidden}
        data={data}
        error={error}
        isPlaceholderData={isPlaceholderData}
        onRetry={() => void refetch()}
        onClear={clearFilters}
        onOpen={(id) => replaceUrl(adminBookingsHref(params, id))}
      />

      <BookingDetailSheet
        bookingParam={bookingParam}
        headingRef={headingRef}
        onClose={() => replaceUrl(adminBookingsHref(params))}
      />
    </div>
  );
}

/**
 * Chip lọc theo khách (people Q8, TL-8): tên từ `meta.customer` của đúng khách đang lọc; chưa có dữ
 * liệu, mã không tồn tại / không phải khách (`null`) → "Khách #12".
 */
export function customerChipLabel(
  customerId: number,
  data: AdminBookingsResponse | undefined,
): string {
  const customer = data?.meta.customer;
  return customer && customer.id === customerId
    ? `Khách: ${customer.name}`
    : `Khách #${customerId}`;
}

/**
 * Bộ lọc gửi cho file xuất: khoảng ngày của danh sách đang hiện (meta.from / meta.to) cộng cụm, sân,
 * trạng thái, khách, sắp xếp; KHÔNG gửi page, id, recurringId, customerId. null khi chưa có dữ liệu
 * hoặc đang lọc theo mã / chuỗi / khách.
 */
export function exportFiltersOf(
  params: AdminBookingsParams,
  data: AdminBookingsResponse | undefined,
  blocked: boolean,
): ExportFilters | null {
  if (blocked || !data || !data.meta.from || !data.meta.to) return null;
  const filters: ExportFilters = { from: data.meta.from, to: data.meta.to, sort: params.sort };
  if (params.venueId !== undefined) {
    filters.venueId = params.venueId;
    if (params.courtId !== undefined) filters.courtId = params.courtId;
  }
  if (params.status !== undefined) filters.status = params.status;
  if (params.q !== undefined) filters.q = params.q;
  return filters;
}

/** "57 đơn · 23/11/2026 – 29/11/2026" (khoảng ngày đã áp); lọc theo mã / chuỗi → "57 đơn". */
export function summaryLine({ meta }: AdminBookingsResponse): string {
  const count = `${meta.total} đơn`;
  if (!meta.from || !meta.to) return count;
  return `${count} · ${formatDateString(meta.from)} – ${formatDateString(meta.to)}`;
}

type BodyProps = {
  params: AdminBookingsParams;
  wide: boolean;
  loading: boolean;
  data: AdminBookingsResponse | undefined;
  error: unknown;
  isPlaceholderData: boolean;
  onRetry: () => void;
  onClear: () => void;
  onOpen: (id: number) => void;
};

/** 4 trạng thái (design 4.4): skeleton / lỗi + Thử lại / rỗng (+ trang vượt) / danh sách + phân trang. */
function ListBody({
  params,
  wide,
  loading,
  data,
  error,
  isPlaceholderData,
  onRetry,
  onClear,
  onOpen,
}: BodyProps) {
  if (loading) return <BookingListSkeleton wide={wide} />;
  if (!data) {
    return (
      <SectionError
        title={LIST_LOAD_ERROR_TITLE}
        message={readErrorMessage(error)}
        onRetry={onRetry}
      />
    );
  }
  if (data.data.length === 0) {
    // Trang vượt số trang: API trả rỗng, tổng vẫn đúng (BR-04, TL-4)
    if (data.meta.total > 0 && params.page > 1) {
      return (
        <EmptyState
          illustration="calendar"
          title="Trang này không có đơn"
          description="Bạn đã đi quá số trang hiện có."
          action={
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pushUrl(adminBookingsHref({ ...params, page: 1 }))}
            >
              Về trang 1
            </Button>
          }
        />
      );
    }
    return (
      <EmptyState
        illustration={hasFilters(params) ? "search" : "calendar"}
        title="Không có đơn nào phù hợp bộ lọc"
        description={hasFilters(params) ? "Thử bỏ bớt điều kiện lọc." : undefined}
        action={
          hasFilters(params) ? (
            <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={onClear}>
              Xoá bộ lọc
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
      <BookingList
        bookings={data.data}
        wide={wide}
        onOpen={onOpen}
        sort={params.sort}
        onSort={(sort) => pushUrl(adminBookingsHref(withSort(params, sort)))}
      />
      <Pagination
        page={params.page}
        totalPages={data.meta.totalPages}
        hrefFor={(page) => adminBookingsHref({ ...params, page })}
      />
    </div>
  );
}
