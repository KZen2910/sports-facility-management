// Dữ liệu của GET /api/me/bookings và POST /api/me/bookings/:id/cancel (design my-account 2.2, 2.3).
// Tiền là chuỗi Decimal ("300000"); thời điểm là ISO UTC, web tự đổi sang giờ Việt Nam.

export const MY_BOOKING_TABS = ["upcoming", "past", "cancelled"] as const;
export type MyBookingTab = (typeof MY_BOOKING_TABS)[number];

export type BookingStatus = "PENDING" | "CONFIRMED" | "CHECKED_IN" | "CANCELLED";

/** Khối `recurring` của một buổi thuộc chuỗi định kỳ (design recurring-booking 2.8). */
export type MyBookingRecurring = {
  id: number;
  /** "Buổi k/n": k không đổi sau khi huỷ lẻ, n = weeks. */
  index: number;
  weeks: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  /** Số buổi của chuỗi còn huỷ được lúc máy chủ trả dữ liệu. */
  cancellableCount: number;
};

export type MyBooking = {
  id: number;
  startAt: string;
  endAt: string;
  totalPrice: string;
  status: BookingStatus;
  cancelledAt: string | null;
  /** Ai huỷ đơn (admin-bookings 2.8, Q4); null khi chưa huỷ. */
  cancelledBy: "CUSTOMER" | "ADMIN" | null;
  /** Lý do sân huỷ hộ; chỉ có khi `cancelledBy = "ADMIN"`, còn lại null. */
  cancelReason: string | null;
  /** Máy chủ tính lúc trả dữ liệu: còn huỷ được (≥ 24 giờ trước giờ chơi, chưa huỷ / nhận sân). */
  cancellable: boolean;
  /** startAt − 24 giờ; null khi đơn đã huỷ. */
  cancelDeadline: string | null;
  court: { id: number; name: string; sport: { id: number; name: string } };
  venue: { id: number; slug: string; name: string; address: string; isActive: boolean };
  /** null với đơn một lần. */
  recurring: MyBookingRecurring | null;
  /**
   * Chỗ ban đầu khi sân đã dời đơn này (admin-calendar-dnd 2.9); null / thiếu khi chưa dời hoặc đã
   * hoàn tác về chỗ cũ. Giờ, sân, giá của đơn luôn là giá trị MỚI.
   */
  rescheduledFrom?: { courtName: string; startAt: string; endAt: string } | null;
};

export type MyBookingsMeta = {
  tab: MyBookingTab;
  /** Trang thực tế (API kẹp về trang cuối khi vượt, TL-9). */
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** Giờ máy chủ lúc trả dữ liệu: tính độ lệch đồng hồ để tự ẩn nút huỷ khi hết hạn (4.1). */
  serverTime: string;
};

export type MyBookingsResponse = { data: MyBooking[]; meta: MyBookingsMeta };
