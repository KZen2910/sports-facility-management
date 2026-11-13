// Kiểu dữ liệu của API đặt sân (design booking 2.3–2.5, api/src/modules/bookings/booking.service.ts,
// browse.service.ts getBookingContext). Tiền là chuỗi Decimal ("300000"), thời điểm là ISO UTC,
// giờ trong ngày "HH:mm" giờ VN ("24:00" giữ nguyên), ngày "yyyy-MM-dd" giờ VN.

export type BookingSport = { id: number; name: string };

/** GET /api/courts/:id/booking-context */
export type BookingContext = {
  courtId: number;
  venue: {
    id: number;
    slug: string;
    name: string;
    address: string;
    openTime: string;
    closeTime: string;
  };
  /** Sân con hiển thị cùng cụm, đã sắp theo môn rồi tên sân. */
  courts: Array<{ id: number; name: string; sport: BookingSport }>;
};

export type BreakdownItem = { start: string; end: string; pricePerHour: string; amount: string };

/** GET /api/bookings/quote */
export type Quote = {
  courtId: number;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  totalPrice: string;
  breakdown: BreakdownItem[];
};

export type BookingStatus = "PENDING" | "CONFIRMED" | "CHECKED_IN" | "CANCELLED";

/** Đơn vừa tạo (201) hoặc đơn của chính khách trong `details.booking` của ALREADY_BOOKED. */
export type Booking = {
  id: number;
  courtId: number;
  startAt: string;
  endAt: string;
  totalPrice: string;
  status: BookingStatus;
  court: { id: number; name: string; sport: BookingSport };
  venue: { id: number; slug: string; name: string; address: string };
};

/** Khoảng giờ gửi lên API (ISO UTC dựng từ giờ VN +07:00). */
export type InstantRange = { startAt: string; endAt: string };

export type CreateBookingBody = InstantRange & { courtId: number; expectedPrice: string };

/** Lựa chọn trên form (đồng bộ với URL). */
export type BookingSelection = {
  courtId: number | null;
  date: string;
  start: string | null;
  duration: number;
};
