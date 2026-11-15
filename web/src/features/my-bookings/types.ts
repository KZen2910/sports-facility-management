// Dữ liệu của GET /api/me/bookings và POST /api/me/bookings/:id/cancel (design my-account 2.2, 2.3).
// Tiền là chuỗi Decimal ("300000"); thời điểm là ISO UTC, web tự đổi sang giờ Việt Nam.

export const MY_BOOKING_TABS = ["upcoming", "past", "cancelled"] as const;
export type MyBookingTab = (typeof MY_BOOKING_TABS)[number];

export type BookingStatus = "PENDING" | "CONFIRMED" | "CHECKED_IN" | "CANCELLED";

export type MyBooking = {
  id: number;
  startAt: string;
  endAt: string;
  totalPrice: string;
  status: BookingStatus;
  cancelledAt: string | null;
  /** Máy chủ tính lúc trả dữ liệu: còn huỷ được (≥ 24 giờ trước giờ chơi, chưa huỷ / nhận sân). */
  cancellable: boolean;
  /** startAt − 24 giờ; null khi đơn đã huỷ. */
  cancelDeadline: string | null;
  court: { id: number; name: string; sport: { id: number; name: string } };
  venue: { id: number; slug: string; name: string; address: string; isActive: boolean };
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
