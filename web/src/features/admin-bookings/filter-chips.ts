import type { FilterChip } from "@/components/filters/active-filter-chips";
import { BOOKING_STATUS } from "@/features/my-bookings/status";
import { formatBookingCode, formatDateString } from "@/lib/format";
import type { AdminBookingsParams } from "./search-params";

// Chip "Đang lọc" của /admin/bookings (design wave5 2.4). Khoảng ngày là 1 chip; bỏ cụm thì bỏ luôn
// sân (sân thuộc cụm). Lọc theo chuỗi định kỳ / theo khách có băng riêng nên không thành chip ở đây.

export type BookingChipKey = "date" | "venue" | "court" | "status" | "q" | "id";

/** Tên đã biết của cụm / sân đang lọc (chưa tải xong thì hiện "#id"). */
export type BookingChipNames = { venueName?: string; courtName?: string };

export function bookingFilterChips(
  params: AdminBookingsParams,
  names: BookingChipNames = {},
): Array<FilterChip & { key: BookingChipKey }> {
  const chips: Array<FilterChip & { key: BookingChipKey }> = [];
  const { from, to } = params;
  if (from !== undefined && to !== undefined) {
    chips.push({
      key: "date",
      label: `Ngày: ${formatDateString(from)} – ${formatDateString(to)}`,
    });
  } else if (from !== undefined) {
    chips.push({ key: "date", label: `Từ ngày ${formatDateString(from)}` });
  } else if (to !== undefined) {
    chips.push({ key: "date", label: `Đến ngày ${formatDateString(to)}` });
  }
  if (params.venueId !== undefined) {
    chips.push({ key: "venue", label: `Cụm: ${names.venueName ?? `#${params.venueId}`}` });
  }
  if (params.courtId !== undefined) {
    chips.push({ key: "court", label: `Sân: ${names.courtName ?? `#${params.courtId}`}` });
  }
  if (params.status !== undefined) {
    chips.push({ key: "status", label: `Trạng thái: ${BOOKING_STATUS[params.status].label}` });
  }
  if (params.q !== undefined) chips.push({ key: "q", label: `Khách: "${params.q}"` });
  if (params.id !== undefined) {
    chips.push({ key: "id", label: `Mã đơn: ${formatBookingCode(params.id)}` });
  }
  return chips;
}

/** Bỏ một bộ lọc: về trang 1, giữ kiểu sắp và lọc theo chuỗi / khách. */
export function withoutBookingFilter(
  params: AdminBookingsParams,
  key: BookingChipKey,
): AdminBookingsParams {
  const next: AdminBookingsParams = { ...params, page: 1 };
  if (key === "date") {
    delete next.from;
    delete next.to;
  } else if (key === "venue") {
    delete next.venueId;
    delete next.courtId;
  } else if (key === "court") {
    delete next.courtId;
  } else {
    delete next[key];
  }
  return next;
}

/** "Xoá tất cả bộ lọc": bỏ mọi chip, vẫn giữ lọc theo chuỗi / khách (có băng và nút riêng). */
export function withoutBookingFilters(params: AdminBookingsParams): AdminBookingsParams {
  const next: AdminBookingsParams = { sort: params.sort, page: 1 };
  if (params.recurringId !== undefined) next.recurringId = params.recurringId;
  if (params.customerId !== undefined) next.customerId = params.customerId;
  return next;
}
