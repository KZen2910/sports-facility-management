import {
  MAX_RANGE_DAYS,
  MIN_DATE,
  fromOfTo,
  isAdminDate,
  isPositiveIntString,
  normalizeSearch,
  rangeDays,
  searchSchema,
} from "@/lib/validation/admin-bookings";
import {
  ADMIN_BOOKING_SORTS,
  BOOKING_STATUSES,
  type AdminBookingSort,
  type BookingStatus,
} from "./types";

// Tham số URL của /admin/bookings (design 4.1, AC-01.3). URL là nguồn trạng thái; đọc MỀM, không
// ném lỗi: tham số sai (ngày sai / ngoài 2000–2099, status lạ, page=0, giá trị lặp) → bỏ tham số
// đó; khoảng ngược hoặc > 92 ngày → bỏ cả from, to; courtId không có venueId → bỏ courtId. Nhờ vậy
// web không bao giờ gửi tham số sai kèm id / recurringId (API nghiêm, Q-QA-01).
// `bookingId` (mở bảng chi tiết, AC-02.3) đọc riêng, không phải bộ lọc.

export type RawParams = { getAll: (name: string) => string[] };

export type AdminBookingsParams = {
  from?: string;
  to?: string;
  venueId?: number;
  courtId?: number;
  status?: BookingStatus;
  q?: string;
  /** "Mã đơn" (TL-1). */
  id?: number;
  recurringId?: number;
  /** Lọc theo khách (people Q8): bỏ khoảng ngày như recurringId; kết hợp AND với recurringId. */
  customerId?: number;
  sort: AdminBookingSort;
  page: number;
};

export const DEFAULT_SORT: AdminBookingSort = "start_asc";
export const MAX_PAGE = 1000;
export const ADMIN_BOOKINGS_PATH = "/admin/bookings";

/** Giá trị duy nhất của một tham số; thiếu hoặc lặp → undefined. */
const single = (raw: RawParams, name: string): string | undefined => {
  const values = raw.getAll(name);
  return values.length === 1 ? values[0] : undefined;
};

const intParam = (raw: RawParams, name: string): number | undefined => {
  const value = single(raw, name);
  return value !== undefined && isPositiveIntString(value) ? Number(value) : undefined;
};

const dateParam = (raw: RawParams, name: string): string | undefined => {
  const value = single(raw, name);
  return value !== undefined && isAdminDate(value) ? value : undefined;
};

const isStatus = (v: string): v is BookingStatus =>
  (BOOKING_STATUSES as readonly string[]).includes(v);
export const isSort = (v: string): v is AdminBookingSort =>
  (ADMIN_BOOKING_SORTS as readonly string[]).includes(v);

function parsePage(raw: RawParams): number {
  const value = single(raw, "page");
  if (value === undefined || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

export function parseAdminBookingsParams(raw: RawParams): AdminBookingsParams {
  const params: AdminBookingsParams = { sort: DEFAULT_SORT, page: parsePage(raw) };

  let from = dateParam(raw, "from");
  const to = dateParam(raw, "to");
  // Chỉ có "Đến ngày" → from = to − 6 như API (Q-QA-02); không ghi from trước 2000-01-01 để API
  // không trả 400 (API tự lùi được, web không được gửi ngày ngoài khoảng).
  if (from === undefined && to !== undefined && fromOfTo(to) >= MIN_DATE) from = fromOfTo(to);
  const customerId = intParam(raw, "customerId");
  // Có customerId → API bỏ khoảng ngày (meta.from / to = null): web cũng không giữ, ô ngày ẩn
  const rangeOk =
    customerId === undefined &&
    (from === undefined ||
      to === undefined ||
      (to >= from && rangeDays(from, to) <= MAX_RANGE_DAYS));
  if (rangeOk) {
    if (from !== undefined) params.from = from;
    if (to !== undefined) params.to = to;
  }

  const venueId = intParam(raw, "venueId");
  if (venueId !== undefined) {
    params.venueId = venueId;
    const courtId = intParam(raw, "courtId");
    if (courtId !== undefined) params.courtId = courtId;
  }

  const status = single(raw, "status");
  if (status !== undefined && isStatus(status)) params.status = status;

  const q = single(raw, "q");
  if (q !== undefined) {
    const normalized = normalizeSearch(q);
    if (searchSchema.safeParse(normalized).success) params.q = normalized;
  }

  const id = intParam(raw, "id");
  if (id !== undefined) params.id = id;
  const recurringId = intParam(raw, "recurringId");
  if (recurringId !== undefined) params.recurringId = recurringId;
  if (customerId !== undefined) params.customerId = customerId;

  const sort = single(raw, "sort");
  if (sort !== undefined && isSort(sort)) params.sort = sort;

  return params;
}

/** `?bookingId=` thô (sheet tự kiểm: sai dạng → "Không tìm thấy đơn", không gọi API). */
export const readBookingId = (raw: RawParams): string | null => raw.getAll("bookingId")[0] ?? null;

/** Mã đơn hợp lệ từ `?bookingId=`, hoặc null. */
export const bookingIdOf = (value: string | null): number | null =>
  value !== null && isPositiveIntString(value) ? Number(value) : null;

/** Chuỗi query (không "?") – dùng cho cả URL trang và API; không ghi giá trị mặc định. */
export function adminBookingsQuery(params: AdminBookingsParams): string {
  const search = new URLSearchParams();
  if (params.from !== undefined) search.set("from", params.from);
  if (params.to !== undefined) search.set("to", params.to);
  if (params.venueId !== undefined) search.set("venueId", String(params.venueId));
  if (params.venueId !== undefined && params.courtId !== undefined) {
    search.set("courtId", String(params.courtId));
  }
  if (params.status !== undefined) search.set("status", params.status);
  if (params.q !== undefined) search.set("q", params.q);
  if (params.id !== undefined) search.set("id", String(params.id));
  if (params.recurringId !== undefined) search.set("recurringId", String(params.recurringId));
  if (params.customerId !== undefined) search.set("customerId", String(params.customerId));
  if (params.sort !== DEFAULT_SORT) search.set("sort", params.sort);
  if (params.page > 1) search.set("page", String(params.page));
  return search.toString();
}

/** Đường dẫn trang; `bookingId` (nếu có) giữ ở cuối. */
export function adminBookingsHref(
  params: AdminBookingsParams,
  bookingId: string | number | null = null,
): string {
  const query = new URLSearchParams(adminBookingsQuery(params));
  if (bookingId !== null) query.set("bookingId", String(bookingId));
  const text = query.toString();
  return text ? `${ADMIN_BOOKINGS_PATH}?${text}` : ADMIN_BOOKINGS_PATH;
}

/** Đổi bộ lọc → về trang 1 (sắp xếp giữ nguyên nếu không đổi). */
export const withFilters = (
  current: AdminBookingsParams,
  filters: Omit<AdminBookingsParams, "sort" | "page">,
): AdminBookingsParams => ({ ...filters, sort: current.sort, page: 1 });

/** Đổi sắp xếp → về trang 1. */
export const withSort = (
  current: AdminBookingsParams,
  sort: AdminBookingSort,
): AdminBookingsParams => ({
  ...current,
  sort,
  page: 1,
});

/** Số bộ lọc đang bật (hiện trên nút "Bộ lọc" ở điện thoại). Khoảng ngày tính là 1. */
export function activeFilterCount(params: AdminBookingsParams): number {
  return [
    params.from !== undefined || params.to !== undefined,
    params.venueId !== undefined,
    params.courtId !== undefined,
    params.status !== undefined,
    params.q !== undefined,
    params.id !== undefined,
  ].filter(Boolean).length;
}

/** Có bộ lọc nào không (nút "Xoá bộ lọc" ở trạng thái rỗng). */
export const hasFilters = (params: AdminBookingsParams): boolean =>
  activeFilterCount(params) > 0 ||
  params.recurringId !== undefined ||
  params.customerId !== undefined;
