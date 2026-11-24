"use client";

import { useEffect, useId, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { UsersRound } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/features/my-bookings/components/pagination";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatInteger } from "@/lib/format";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { isCustomerSort, type CustomerSort } from "@/lib/validation/people";
import { useCustomerList } from "../api";
import { CUSTOMERS_LOAD_ERROR_TITLE, isForbidden, readErrorMessage } from "../errors";
import {
  customersHref,
  hasCustomerFilters,
  parseCustomerParams,
  readCustomerId,
  withCustomerFilters,
  withCustomerSort,
  type CustomerParams,
} from "../search-params";
import type { CustomerListResponse } from "../types";
import { CustomerDetailSheet } from "./customer-detail-sheet";
import { CustomerList } from "./customer-list";
import { PeopleFilterForm, SELECT_CLASS } from "./people-filter-form";
import { PeopleListSkeleton } from "./staff-list";

// /admin/customers phía trình duyệt (people design 4.2, US-05..US-07). URL là nguồn trạng thái (đọc
// mềm); đổi bộ lọc / sắp / trang ghi URL bằng history.pushState; mở / đóng chi tiết chỉ đổi
// `customerId` bằng replaceState (như /admin/bookings). Không có nút "Thêm" (khách tự đăng ký).

export const PAGE_TITLE = "Khách hàng";

const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

const SORT_OPTIONS: ReadonlyArray<{ value: CustomerSort; label: string }> = [
  { value: "created_desc", label: "Mới đăng ký nhất" },
  { value: "name_asc", label: "Tên A–Z" },
  { value: "upcoming_desc", label: "Nhiều đơn sắp tới nhất" },
];

export function CustomersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = parseCustomerParams(searchParams);
  const customerParam = readCustomerId(searchParams);
  const wide = useMediaQuery("(min-width: 768px)");
  const sortId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const query = useCustomerList(params);
  const { data, error, isError, isPending, isPlaceholderData, refetch } = query;
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isForbidden(isError ? error : null);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const filterKey = customersHref({ ...params, sort: "created_desc", page: 1 });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
      <div className="flex flex-col gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight focus-visible:outline-none"
        >
          {PAGE_TITLE}
        </h1>
        <p className="min-h-5 text-sm text-foreground/75" aria-live="polite">
          {data && !isPlaceholderData && `${formatInteger(data.meta.total)} khách hàng`}
        </p>
      </div>

      <PeopleFilterForm
        key={filterKey}
        value={params}
        label="Họ tên, email hoặc số điện thoại"
        onApply={(filters) => pushUrl(customersHref(withCustomerFilters(params, filters)))}
        onClear={() => pushUrl(customersHref({ sort: params.sort, page: 1 }))}
      />

      <div className="flex items-center justify-end gap-2">
        <label htmlFor={sortId} className="text-sm font-medium whitespace-nowrap">
          Sắp xếp
        </label>
        <select
          id={sortId}
          value={params.sort}
          onChange={(event) => {
            const sort = event.target.value;
            if (isCustomerSort(sort)) pushUrl(customersHref(withCustomerSort(params, sort)));
          }}
          className={cn(SELECT_CLASS, "w-auto")}
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <ListBody
        params={params}
        wide={wide}
        loading={isPending || authRedirect || forbidden}
        data={data}
        error={error}
        isPlaceholderData={isPlaceholderData}
        onRetry={() => void refetch()}
        onOpen={(id) => replaceUrl(customersHref(params, id))}
      />

      <CustomerDetailSheet
        customerParam={customerParam}
        headingRef={headingRef}
        onClose={() => replaceUrl(customersHref(params))}
      />
    </div>
  );
}

type BodyProps = {
  params: CustomerParams;
  wide: boolean;
  loading: boolean;
  data: CustomerListResponse | undefined;
  error: unknown;
  isPlaceholderData: boolean;
  onRetry: () => void;
  onOpen: (id: number) => void;
};

/** 4 trạng thái: skeleton / lỗi + Thử lại / rỗng (chưa có, không khớp, trang vượt) / danh sách. */
function ListBody({
  params,
  wide,
  loading,
  data,
  error,
  isPlaceholderData,
  onRetry,
  onOpen,
}: BodyProps) {
  if (loading) return <PeopleListSkeleton wide={wide} label="Đang tải danh sách khách hàng" />;
  if (!data) {
    return (
      <SectionError
        title={CUSTOMERS_LOAD_ERROR_TITLE}
        message={readErrorMessage(error)}
        onRetry={onRetry}
      />
    );
  }
  if (data.data.length === 0) {
    const icon = <UsersRound aria-hidden="true" />;
    if (data.meta.total > 0 && params.page > 1) {
      return (
        <EmptyState
          icon={icon}
          title="Trang này không có khách hàng"
          action={
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pushUrl(customersHref({ ...params, page: 1 }))}
            >
              Về trang 1
            </Button>
          }
        />
      );
    }
    if (hasCustomerFilters(params)) {
      return (
        <EmptyState
          icon={icon}
          title="Không có khách hàng nào phù hợp"
          description="Thử bỏ bớt điều kiện lọc."
          action={
            <Button
              type="button"
              variant="outline"
              className={TOUCH_TARGET}
              onClick={() => pushUrl(customersHref({ sort: params.sort, page: 1 }))}
            >
              Xoá bộ lọc
            </Button>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={icon}
        title="Chưa có khách hàng nào"
        description="Khách tự đăng ký tài khoản để đặt sân."
      />
    );
  }
  return (
    <div
      aria-busy={isPlaceholderData}
      className={cn("flex flex-col gap-6 transition-opacity", isPlaceholderData && "opacity-60")}
    >
      <CustomerList customers={data.data} wide={wide} onOpen={onOpen} />
      <Pagination
        page={params.page}
        totalPages={data.meta.totalPages}
        hrefFor={(page) => customersHref({ ...params, page })}
      />
    </div>
  );
}
