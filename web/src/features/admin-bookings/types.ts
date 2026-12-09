import type { BookingStatus } from "@/features/my-bookings/types";
import type { StaffBooking, StaffCourt, StaffSchedule } from "@/features/staff-schedule/types";
import type { UndoInfo } from "@/features/booking-status/types";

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
  customer: { id: number; name: string } | null;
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
  /** Dời đơn (admin-calendar-dnd 2.9): nút "Dời đơn" chỉ hiện khi true (máy chủ vẫn kiểm lại). */
  movable: boolean;
  /** Lịch sử dời / hoàn tác theo thứ tự thời gian; đơn chưa dời → []. */
  moves: MoveHistoryItem[];
  /** Lịch sử huỷ / hoàn tác huỷ / check-in / hoàn tác check-in theo `id` tăng dần (ux-power 2.9). */
  statusEvents: StatusEventItem[];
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

/** Một dòng lịch sử trạng thái (ux-power 2.9, BR-16). `actor` chỉ có tên + vai trò; tài khoản đã xoá → null. */
export type StatusEventKind = "CANCEL" | "UNCANCEL" | "CHECK_IN" | "UNDO_CHECK_IN";

export type StatusEventItem = {
  id: number;
  kind: StatusEventKind;
  at: string;
  /** Luôn có (BR-08, T-3); `name` null khi tài khoản đã xoá. `null` chỉ là dữ liệu cũ, chấp nhận để an toàn. */
  actor: { name: string | null; role: "CUSTOMER" | "STAFF" | "ADMIN" } | null;
  fromStatus: BookingStatus;
  toStatus: BookingStatus;
  reason: string | null;
};

/** Huỷ một đơn: chi tiết đơn + `undo` để hiện toast "Hoàn tác" (ux-power 2.3). */
export type CancelBookingResponse = {
  data: AdminBookingDetail & { undo: UndoInfo };
  meta: ServerMeta;
};

export type CancelSeriesResponse = {
  data: { recurringId: number; cancelledCount: number };
  meta: ServerMeta;
};

/** Một lần dời / hoàn tác trong chi tiết đơn (admin-calendar-dnd 2.9). Tiền là chuỗi Decimal. */
export type MoveSpot = { courtName: string; startAt: string; endAt: string; totalPrice: string };

export type MoveHistoryItem = {
  id: number;
  kind: "MOVE" | "UNDO";
  at: string;
  /** Chỉ tên Quản lý; tài khoản đã xoá → null. */
  actor: { name: string } | null;
  from: MoveSpot;
  to: MoveSpot;
};

/** Khối đơn trong lịch tổng = đơn của lịch nhân viên + 2 cờ của dời đơn (admin-calendar-dnd 2.9). */
export type AdminCalendarBooking = StaffBooking & {
  /** Kéo / dời được (máy chủ đã tính cả quyền demo). */
  canMove: boolean;
  /** Đang ở khác chỗ ban đầu → nhãn "Đã dời". */
  moved: boolean;
};

export type AdminCalendarCourt = Omit<StaffCourt, "bookings"> & {
  bookings: AdminCalendarBooking[];
};

/** Lịch tuần một cụm: sân con dùng gần nguyên StaffCourt (TL-10) để dùng lại ScheduleGrid. */
export type AdminCalendar = Pick<
  StaffSchedule,
  "venue" | "slotMinutes" | "gridStart" | "gridEnd"
> & {
  weekStart: string;
  days: string[];
  summary: { total: number; checkedIn: number; totalAmount: string };
  courts: AdminCalendarCourt[];
};

export type AdminCalendarResponse = { data: AdminCalendar; meta: ServerMeta };

// --- Dời đơn (admin-calendar-dnd 2.3–2.5) ----------------------------------------------------

/** FREE trống · BUSY trùng đơn khác · PAST đã qua · CURRENT đúng chỗ hiện tại của đơn. */
export type MoveSlotStatus = "FREE" | "BUSY" | "PAST" | "CURRENT";

export type MoveSlot = { startAt: string; status: MoveSlotStatus; totalPrice: string | null };

export type MoveOptions = {
  booking: {
    id: number;
    courtId: number;
    startAt: string;
    endAt: string;
    durationMinutes: number;
    totalPrice: string;
  };
  /** Ngày VN "yyyy-MM-dd". */
  date: string;
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  courts: Array<{ id: number; name: string; slots: MoveSlot[] }>;
};

export type MoveOptionsResponse = { data: MoveOptions; meta: ServerMeta };

/** Trạng thái web đã thấy (BR-08): máy chủ so lại sau khi khoá dòng. */
export type MoveExpected = { courtId: number; startAt: string; status: BookingStatus };

export type MoveVariables = {
  id: number;
  courtId: number;
  startAt: string;
  expectedPrice: string;
  expected: MoveExpected;
};

export type MoveResponse = {
  data: { booking: AdminBookingDetail; move: { id: number; undoUntil: string } };
  meta: ServerMeta;
};

export type UndoMoveVariables = { id: number; moveId: number };

export type UndoMoveResponse = { data: { booking: AdminBookingDetail }; meta: ServerMeta };
