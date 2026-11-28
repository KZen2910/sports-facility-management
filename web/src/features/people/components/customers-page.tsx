"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { useEffect, useId, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ActiveFilterChips } from "@/components/filters/active-filter-chips";
import { DensityToggle } from "@/components/data-table/density-toggle";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatInteger } from "@/lib/format";
import { pushUrl, replaceUrl } from "@/lib/url-history";
import { cn } from "@/lib/utils";
import { isCustomerSort, type CustomerSort } from "@/lib/validation/people";
import { useCustomerList } from "../api";
import { CUSTOMERS_LOAD_ERROR_TITLE, isForbidden } from "../errors";
import {
  customersHref,
  hasCustomerFilters,
  parseCustomerParams,
  readCustomerId,
  withCustomerFilters,
  withCustomerSort,
} from "../search-params";
import {
  customerFilterChips,
  withoutCustomerFilter,
  withoutCustomerFilters,
  type CustomerChipKey,
} from "../filter-chips";
import { CustomerDetailSheet } from "./customer-detail-sheet";
import { CustomerList } from "./customer-list";
import { PeopleFilterForm, SELECT_CLASS } from "./people-filter-form";
import { PeopleListBody } from "./people-list-body";

// /admin/customers phía trình duyệt (people design 4.2, US-05..US-07). URL là nguồn trạng thái (đọc
// mềm); đổi bộ lọc / sắp / trang ghi URL bằng history.pushState; mở / đóng chi tiết chỉ đổi
// `customerId` bằng replaceState (như /admin/bookings). Không có nút "Thêm" (khách tự đăng ký).

export const PAGE_TITLE = "Khách hàng";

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
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader
        headingRef={headingRef}
        title={PAGE_TITLE}
        description={
          <span className="block min-h-5 text-foreground/75" aria-live="polite">
            {data && !isPlaceholderData && `${formatInteger(data.meta.total)} khách hàng`}
          </span>
        }
      />

      <PeopleFilterForm
        key={filterKey}
        value={params}
        label="Họ tên, email hoặc số điện thoại"
        onApply={(filters) => pushUrl(customersHref(withCustomerFilters(params, filters)))}
        onClear={() => pushUrl(customersHref({ sort: params.sort, page: 1 }))}
      />

      <ActiveFilterChips
        chips={customerFilterChips(params)}
        onRemove={(key) =>
          pushUrl(customersHref(withoutCustomerFilter(params, key as CustomerChipKey)))
        }
        onClearAll={() => pushUrl(customersHref(withoutCustomerFilters(params)))}
      />

      {wide ? (
        // Có bảng thì tiêu đề cột là chỗ sắp xếp (wave5 2.2): bỏ ô chọn trùng, thêm nút Gọn
        <div className="flex items-center justify-end">
          <DensityToggle />
        </div>
      ) : (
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
      )}

      <PeopleListBody
        noun="khách hàng"
        errorTitle={CUSTOMERS_LOAD_ERROR_TITLE}
        emptyDescription="Khách tự đăng ký tài khoản để đặt sân."
        wide={wide}
        loading={isPending || authRedirect || forbidden}
        data={data}
        error={error}
        isPlaceholderData={isPlaceholderData}
        onRetry={() => void refetch()}
        page={params.page}
        filtered={hasCustomerFilters(params)}
        hrefFor={(page) => customersHref({ ...params, page })}
        clearHref={customersHref({ sort: params.sort, page: 1 })}
        renderList={(customers) => (
          <CustomerList
            customers={customers}
            wide={wide}
            onOpen={(id) => replaceUrl(customersHref(params, id))}
            sort={params.sort}
            onSort={(sort) => pushUrl(customersHref(withCustomerSort(params, sort)))}
          />
        )}
      />

      <CustomerDetailSheet
        customerParam={customerParam}
        headingRef={headingRef}
        onClose={() => replaceUrl(customersHref(params))}
      />
    </div>
  );
}
