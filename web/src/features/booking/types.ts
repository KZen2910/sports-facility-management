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

export type BookingMode = "once" | "recurring";

/** Lựa chọn trên form (đồng bộ với URL). Ở chế độ định kỳ `date` là ngày bắt đầu. */
export type BookingSelection = {
  courtId: number | null;
  date: string;
  start: string | null;
  duration: number;
  mode: BookingMode;
  /** Số tuần 2–12 (chỉ dùng khi mode = "recurring"). */
  weeks: number;
};

// --- Đặt định kỳ (design recurring-booking 2.3, 2.4, 2.6) ---------------------------------------

export type SessionAvailability = "AVAILABLE" | "BOOKED" | "MINE";

export type RecurringPreviewSession = InstantRange & {
  index: number;
  /** Ngày VN "yyyy-MM-dd". */
  date: string;
  price: string;
  availability: SessionAvailability;
};

/** GET /api/recurring-bookings/preview */
export type RecurringPreview = {
  courtId: number;
  weeks: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  durationMinutes: number;
  pricePerSession: string;
  /** Tổng của đủ `weeks` buổi (số tiền nếu đặt được). */
  totalPrice: string;
  breakdown: BreakdownItem[];
  sessions: RecurringPreviewSession[];
  conflictCount: number;
  conflictDates: string[];
};

export type RecurringSession = InstantRange & {
  id: number;
  /** "Buổi k/n", không đổi sau khi huỷ lẻ. */
  index: number;
  totalPrice: string;
  status: BookingStatus;
  cancelledAt: string | null;
  cancellable: boolean;
  cancelDeadline: string | null;
};

/** 201 của đặt chuỗi, `details.recurring` của ALREADY_BOOKED, xem / huỷ một chuỗi. */
export type RecurringView = {
  id: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  weeks: number;
  status: "ACTIVE" | "CANCELLED" | "ENDED";
  /** Tổng các buổi chưa huỷ. */
  totalPrice: string;
  court: { id: number; name: string; sport: BookingSport };
  venue: { id: number; slug: string; name: string; address: string; isActive: boolean };
  sessions: RecurringSession[];
  cancellableCount: number;
};

export type RecurringPreviewParams = InstantRange & { courtId: number; weeks: number };

export type CreateRecurringBody = RecurringPreviewParams & { expectedTotal: string };
