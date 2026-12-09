// Tám sự kiện gửi email (requirements email BR-01, design 2.3). Service gọi notify(event) SAU khi
// transaction / câu UPDATE đã commit, chỉ trên nhánh thành công (ADR-0014).
//
// Sự kiện huỷ nhiều buổi (4, 6, 7) mang `candidateIds` + `cancelledAt` (= `now` của câu UPDATE):
// notifier chỉ đọc các dòng `id IN candidateIds AND status = CANCELLED AND cancelled_at = now AND
// cancelled_by = …` – đúng các dòng CHÍNH câu UPDATE đó đã đổi (DATETIME(3) giữ tới mili giây).

export type NotificationEvent =
  | { kind: "BOOKING_CONFIRMED"; bookingId: number }
  | { kind: "SERIES_CONFIRMED"; recurringId: number }
  // statusEventId (ux-power 2.8): dòng CANCEL của booking_status_events; có → gửi TRỄ và loader chỉ gửi
  // khi đó vẫn là dòng mới nhất và đơn còn CANCELLED. Thiếu = đường cũ, gửi như trước.
  | { kind: "BOOKING_CANCELLED_BY_CUSTOMER"; bookingId: number; statusEventId?: number }
  | {
      kind: "SERIES_CANCELLED_BY_CUSTOMER";
      recurringId: number;
      candidateIds: number[];
      cancelledAt: Date;
    }
  | { kind: "BOOKING_CANCELLED_BY_ADMIN"; bookingId: number; statusEventId?: number }
  | {
      kind: "SERIES_CANCELLED_BY_ADMIN";
      recurringId: number;
      candidateIds: number[];
      cancelledAt: Date;
      adminId: number;
    }
  // Quản lý dời / hoàn tác đơn (admin-calendar-dnd 2.7): gửi TRỄ qua notifyAfter; moveId = dòng
  // booking_moves của thao tác này – loader chỉ gửi khi đó vẫn là dòng mới nhất của đơn
  | { kind: "BOOKING_RESCHEDULED"; bookingId: number; moveId: number }
  | {
      kind: "CUSTOMER_BOOKINGS_CANCELLED";
      customerId: number;
      candidateIds: number[];
      cancelledAt: Date;
      adminId: number;
    };

export type EmailKind = NotificationEvent["kind"];

// Mã tham chiếu trong log: booking:<id> | recurring:<id> | customer:<id> (design 3.4)
export const refOf = (event: NotificationEvent): string => {
  switch (event.kind) {
    case "BOOKING_CONFIRMED":
    case "BOOKING_CANCELLED_BY_CUSTOMER":
    case "BOOKING_CANCELLED_BY_ADMIN":
    case "BOOKING_RESCHEDULED":
      return `booking:${event.bookingId}`;
    case "SERIES_CONFIRMED":
    case "SERIES_CANCELLED_BY_CUSTOMER":
    case "SERIES_CANCELLED_BY_ADMIN":
      return `recurring:${event.recurringId}`;
    case "CUSTOMER_BOOKINGS_CANCELLED":
      return `customer:${event.customerId}`;
  }
};

// Thư do Quản lý gây ra (huỷ hộ đơn / chuỗi, ngừng khách kèm huỷ): không tính / không bị chặn bởi
// các hạn mức chống lạm dụng (recipientGuard). Bảng có kiểu: thêm sự kiện mới phải chọn rõ.
const BY_ADMIN: { [K in EmailKind]: boolean } = {
  BOOKING_CONFIRMED: false,
  SERIES_CONFIRMED: false,
  BOOKING_CANCELLED_BY_CUSTOMER: false,
  SERIES_CANCELLED_BY_CUSTOMER: false,
  BOOKING_CANCELLED_BY_ADMIN: true,
  SERIES_CANCELLED_BY_ADMIN: true,
  CUSTOMER_BOOKINGS_CANCELLED: true,
  BOOKING_RESCHEDULED: true,
};

export const isAdminTriggered = (kind: EmailKind): boolean => BY_ADMIN[kind];
