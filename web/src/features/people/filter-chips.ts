import type { FilterChip } from "@/components/filters/active-filter-chips";
import type { CustomerParams } from "./search-params";

// Chip "Đang lọc" của /admin/customers (design wave5 2.4): ô tìm và trạng thái.

export type CustomerChipKey = "q" | "status";

const STATUS_LABEL = { ACTIVE: "Đang hoạt động", INACTIVE: "Ngừng hoạt động" } as const;

export function customerFilterChips(
  params: CustomerParams,
): Array<FilterChip & { key: CustomerChipKey }> {
  const chips: Array<FilterChip & { key: CustomerChipKey }> = [];
  if (params.q !== undefined) chips.push({ key: "q", label: `Tìm: "${params.q}"` });
  if (params.status !== undefined) {
    chips.push({ key: "status", label: `Trạng thái: ${STATUS_LABEL[params.status]}` });
  }
  return chips;
}

/** Bỏ một bộ lọc: về trang 1, giữ kiểu sắp. */
export function withoutCustomerFilter(
  params: CustomerParams,
  key: CustomerChipKey,
): CustomerParams {
  const next: CustomerParams = { ...params, page: 1 };
  delete next[key];
  return next;
}

/** Xoá tất cả bộ lọc: về trang 1, giữ kiểu sắp. */
export const withoutCustomerFilters = (params: CustomerParams): CustomerParams => ({
  sort: params.sort,
  page: 1,
});
