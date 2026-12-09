import type { UndoInfo } from "@/features/booking-status/types";
import type { BookingStatus } from "@/features/my-bookings/types";

// Dữ liệu của /api/staff/* (design staff-schedule 2.3–2.5). Tiền là chuỗi Decimal ("270000"); thời
// điểm ISO UTC; `date` là ngày VN "yyyy-MM-dd"; giờ "HH:mm" giờ VN ("24:00" giữ nguyên, ADR-0004).
// Không có email / userId của khách (BR-04).

export type { BookingStatus };

export type ServerMeta = { serverTime: string };

/** Một cụm trong ô chọn (GET /api/staff/venues, đã sắp A→Z). */
export type StaffVenue = { id: number; slug: string; name: string; isActive: boolean };

export type StaffVenuesResponse = { data: StaffVenue[]; meta: ServerMeta };

export type StaffBooking = {
  id: number;
  startAt: string;
  endAt: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  totalPrice: string;
  /** contactMasked: true → `phone` đã che trên bản demo (admin-bookings 2.11, C-1), chỉ để hiển thị. */
  customer: { name: string; phone: string | null; contactMasked: boolean };
  /** null với đơn một lần; "Định kỳ k/n" (Q16). */
  recurring: { index: number; weeks: number } | null;
  /** Cửa sổ check-in: startAt − 30 phút ≤ now < endAt (BR-05). */
  checkIn: { opensAt: string; closesAt: string };
  checkedInAt: string | null;
  /** Chỉ tên (API không trả id tài khoản – T3). null khi chưa check-in hoặc tài khoản người check-in đã xoá (TL-3). */
  checkedInBy: { name: string } | null;
};

export type StaffCourt = {
  id: number;
  name: string;
  isActive: boolean;
  sport: { id: number; name: string };
  bookings: StaffBooking[];
};

export type StaffSchedule = {
  date: string;
  venue: {
    id: number;
    slug: string;
    name: string;
    isActive: boolean;
    openTime: string;
    closeTime: string;
  };
  slotMinutes: number;
  gridStart: string;
  gridEnd: string;
  summary: { total: number; checkedIn: number };
  courts: StaffCourt[];
};

export type StaffScheduleResponse = { data: StaffSchedule; meta: ServerMeta };

/** Check-in: đơn + `undo` để hiện toast "Hoàn tác" (ux-power 2.6). */
export type CheckInResponse = { data: StaffBooking & { undo: UndoInfo }; meta: ServerMeta };

/** Hoàn tác check-in: đơn về "Đã xác nhận", không có `undo` mới (ux-power 2.7). */
export type UndoCheckInResponse = { data: StaffBooking; meta: ServerMeta };
