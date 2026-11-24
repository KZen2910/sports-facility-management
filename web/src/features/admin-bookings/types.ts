import type { BookingStatus } from "@/features/my-bookings/types";
import type { StaffCourt, StaffSchedule } from "@/features/staff-schedule/types";

// Dữ liệu của /api/admin/bookings, /api/admin/recurring-bookings, /api/admin/calendar (design
// admin-bookings 2.3–2.7). Tiền là chuỗi Decimal ("450000"); thời điểm ISO UTC; `date` là ngày VN
// "yyyy-MM-dd"; giờ "HH:mm" giờ VN ("24:00" giữ nguyên, ADR-0004).

export type { BookingStatus };

export const ADMIN_BOOKING_SORTS = ["start_asc", "start_desc"] as const;
export type AdminBookingSort = (typeof ADMIN_BOOKING_SORTS)[number];

export const BOOKING_STATUSES = ["PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"] as const;

export type ServerMeta = { serverTime: string };

/** Một dòng của danh sách (không có email – TL-13). */
export type AdminBookingItem = {
  id: number;
  date: string;
  startAt: string;
  endAt: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  totalPrice: string;
  createdAt: string;
  venue: { id: number; slug: string; name: string; isActive: boolean };
  court: { id: number; name: string; isActive: boolean };
  sport: { id: number; name: string };
  /** contactMasked: true → `phone` đã che trên bản demo (design 2.11, C-1), chỉ để hiển thị. */
  customer: { name: string; phone: string | null; contactMasked: boolean };
  /** null với đơn một lần. */
  recurring: { id: number; index: number; weeks: number } | null;
};

export type AdminBookingsMeta = ServerMeta & {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** Khoảng ngày đã áp (sau khi điền mặc định); null khi lọc theo mã đơn / chuỗi. */
  from: string | null;
  to: string | null;
  sort: AdminBookingSort;
  /** Khách đang lọc (`customerId`, people Q8): null khi không lọc hoặc mã không phải khách. */
  customer?: { id: number; name: string } | null;
};

export type AdminBookingsResponse = { data: AdminBookingItem[]; meta: AdminBookingsMeta };

export type AdminBookingDetail = Omit<AdminBookingItem, "customer" | "recurring"> & {
  /** contactMasked: true → `phone`, `email` đã che (design 2.11, C-1): không tạo link tel: / mailto:. */
  customer: { name: string; phone: string | null; email: string; contactMasked: boolean };
  checkedInAt: string | null;
  /** Chỉ tên; tài khoản đã xoá → null (BR-08). */
  checkedInBy: { name: string } | null;
  cancelledAt: string | null;
  cancelledBy: "CUSTOMER" | "ADMIN" | null;
  cancelReason: string | null;
  cancelledByUser: { name: string } | null;
  /** Gợi ý cho giao diện (máy chủ vẫn quyết định khi huỷ). */
  cancellable: boolean;
  recurring: {
    id: number;
    index: number;
    weeks: number;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    cancellableCount: number;
    cancellableFrom: string | null;
    cancellableTo: string | null;
  } | null;
};

export type AdminBookingDetailResponse = { data: AdminBookingDetail; meta: ServerMeta };

export type CancelSeriesResponse = {
  data: { recurringId: number; cancelledCount: number };
  meta: ServerMeta;
};

/** Lịch tuần một cụm: sân con dùng nguyên StaffCourt (TL-10) để dùng lại ScheduleGrid. */
export type AdminCalendar = Pick<
  StaffSchedule,
  "venue" | "slotMinutes" | "gridStart" | "gridEnd"
> & {
  weekStart: string;
  days: string[];
  summary: { total: number; checkedIn: number; totalAmount: string };
  courts: StaffCourt[];
};

export type AdminCalendarResponse = { data: AdminCalendar; meta: ServerMeta };
