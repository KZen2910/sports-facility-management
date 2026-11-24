import {
  isPositiveIntString,
  normalizeSearch,
  searchSchema,
} from "@/lib/validation/admin-bookings";
import {
  isAccountStatus,
  isCustomerSort,
  type AccountStatusFilter,
  type CustomerSort,
} from "@/lib/validation/people";

// Tham số URL của /admin/staff và /admin/customers (people design 4.1, 4.2, AC-01.2, AC-01.3). URL là
// nguồn trạng thái; đọc MỀM như admin-bookings: tham số sai (status lạ, page=0, venueId=abc, q 1 ký
// tự, giá trị lặp) → bỏ tham số đó, không ném lỗi, nên web không bao giờ gửi tham số sai cho API.
// `customerId` (mở bảng chi tiết khách) đọc riêng, không phải bộ lọc.

export type RawParams = { getAll: (name: string) => string[] };

export type StaffParams = {
  q?: string;
  status?: AccountStatusFilter;
  venueId?: number;
  page: number;
};

export type CustomerParams = {
  q?: string;
  status?: AccountStatusFilter;
  sort: CustomerSort;
  page: number;
};

export const STAFF_PATH = "/admin/staff";
export const CUSTOMERS_PATH = "/admin/customers";
export const DEFAULT_CUSTOMER_SORT: CustomerSort = "created_desc";
export const MAX_PAGE = 1000;

/** Giá trị duy nhất của một tham số; thiếu hoặc lặp → undefined. */
const single = (raw: RawParams, name: string): string | undefined => {
  const values = raw.getAll(name);
  return values.length === 1 ? values[0] : undefined;
};

function parsePage(raw: RawParams): number {
  const value = single(raw, "page");
  if (value === undefined || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

function parseQ(raw: RawParams): string | undefined {
  const value = single(raw, "q");
  if (value === undefined) return undefined;
  const normalized = normalizeSearch(value);
  return searchSchema.safeParse(normalized).success ? normalized : undefined;
}

function parseStatus(raw: RawParams): AccountStatusFilter | undefined {
  const value = single(raw, "status");
  return value !== undefined && isAccountStatus(value) ? value : undefined;
}

export function parseStaffParams(raw: RawParams): StaffParams {
  const params: StaffParams = { page: parsePage(raw) };
  const q = parseQ(raw);
  if (q !== undefined) params.q = q;
  const status = parseStatus(raw);
  if (status !== undefined) params.status = status;
  const venueId = single(raw, "venueId");
  if (venueId !== undefined && isPositiveIntString(venueId)) params.venueId = Number(venueId);
  return params;
}

export function parseCustomerParams(raw: RawParams): CustomerParams {
  const params: CustomerParams = { sort: DEFAULT_CUSTOMER_SORT, page: parsePage(raw) };
  const q = parseQ(raw);
  if (q !== undefined) params.q = q;
  const status = parseStatus(raw);
  if (status !== undefined) params.status = status;
  const sort = single(raw, "sort");
  if (sort !== undefined && isCustomerSort(sort)) params.sort = sort;
  return params;
}

/** Chuỗi query (không "?") cho cả URL trang và API; không ghi giá trị mặc định. */
export function staffQuery(params: StaffParams): string {
  const search = new URLSearchParams();
  if (params.q !== undefined) search.set("q", params.q);
  if (params.status !== undefined) search.set("status", params.status);
  if (params.venueId !== undefined) search.set("venueId", String(params.venueId));
  if (params.page > 1) search.set("page", String(params.page));
  return search.toString();
}

export function customersQuery(params: CustomerParams): string {
  const search = new URLSearchParams();
  if (params.q !== undefined) search.set("q", params.q);
  if (params.status !== undefined) search.set("status", params.status);
  if (params.sort !== DEFAULT_CUSTOMER_SORT) search.set("sort", params.sort);
  if (params.page > 1) search.set("page", String(params.page));
  return search.toString();
}

const withQuery = (path: string, query: string) => (query ? `${path}?${query}` : path);

export const staffHref = (params: StaffParams): string => withQuery(STAFF_PATH, staffQuery(params));

/** Đường dẫn trang khách; `customerId` (nếu có) giữ ở cuối. */
export function customersHref(
  params: CustomerParams,
  customerId: string | number | null = null,
): string {
  const query = new URLSearchParams(customersQuery(params));
  if (customerId !== null) query.set("customerId", String(customerId));
  return withQuery(CUSTOMERS_PATH, query.toString());
}

/** `?customerId=` thô (sheet tự kiểm: sai dạng → "Không tìm thấy khách hàng", không gọi API). */
export const readCustomerId = (raw: RawParams): string | null =>
  raw.getAll("customerId")[0] ?? null;

/** Mã khách hợp lệ từ `?customerId=`, hoặc null. */
export const customerIdOf = (value: string | null): number | null =>
  value !== null && isPositiveIntString(value) ? Number(value) : null;

/** Bộ lọc của form (ô tìm, trạng thái, cụm). */
export type StaffFilters = Omit<StaffParams, "page">;
export type CustomerFilters = Omit<CustomerParams, "sort" | "page">;

/** Đổi bộ lọc → về trang 1. */
export const withStaffFilters = (filters: StaffFilters): StaffParams => ({ ...filters, page: 1 });

/** Đổi bộ lọc → về trang 1, giữ kiểu sắp. */
export const withCustomerFilters = (
  current: CustomerParams,
  filters: CustomerFilters,
): CustomerParams => ({ ...filters, sort: current.sort, page: 1 });

/** Đổi kiểu sắp → về trang 1. */
export const withCustomerSort = (current: CustomerParams, sort: CustomerSort): CustomerParams => ({
  ...current,
  sort,
  page: 1,
});

export const hasStaffFilters = (p: StaffParams): boolean =>
  p.q !== undefined || p.status !== undefined || p.venueId !== undefined;

export const hasCustomerFilters = (p: CustomerParams): boolean =>
  p.q !== undefined || p.status !== undefined;
