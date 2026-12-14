// Mười sự kiện gửi email (requirements email BR-01, design 2.3). Service gọi notify(event) SAU khi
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
    }
  // Quên mật khẩu bằng OTP (forgot-password-otp, ADR-0031). `code` là mã RÕ, chỉ nằm trong bộ nhớ của
  // sự kiện (không vào log, ref, Message-ID, DB); loader chỉ đọc dòng mã theo `codeId` để kiểm còn hiệu lực.
  | { kind: "PASSWORD_RESET_CODE"; userId: number; codeId: number; code: string }
  | { kind: "PASSWORD_CHANGED"; userId: number; changedAt: Date };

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
    case "PASSWORD_RESET_CODE":
    case "PASSWORD_CHANGED":
      return `user:${event.userId}`;
  }
};

// Hạng hạn mức của từng loại thư (recipientGuard). Bảng có kiểu: thêm sự kiện mới phải chọn rõ.
//   customer: do khách / luồng đặt sân gây ra, chịu đủ hạn mức (b) 20 / người nhận, (e) 10 / tài khoản, (d) tổng.
//   admin: Quản lý gây ra (huỷ hộ, đổi lịch): không chặn, không tính hạn mức nào.
//   security: thư bảo mật (OTP, đã đổi mật khẩu): không bị / không tính (b) và (e) để khách vừa đặt nhiều
//   đơn vẫn nhận được mã; CÓ tính hạn mức tổng (d) để bảo vệ hạn mức nhà cung cấp SMTP (BR-06, BR-11).
export type MailQuota = "customer" | "admin" | "security";

const QUOTA_OF: { [K in EmailKind]: MailQuota } = {
  BOOKING_CONFIRMED: "customer",
  SERIES_CONFIRMED: "customer",
  BOOKING_CANCELLED_BY_CUSTOMER: "customer",
  SERIES_CANCELLED_BY_CUSTOMER: "customer",
  BOOKING_CANCELLED_BY_ADMIN: "admin",
  SERIES_CANCELLED_BY_ADMIN: "admin",
  CUSTOMER_BOOKINGS_CANCELLED: "admin",
  BOOKING_RESCHEDULED: "admin",
  PASSWORD_RESET_CODE: "security",
  PASSWORD_CHANGED: "security",
};

export const quotaOf = (kind: EmailKind): MailQuota => QUOTA_OF[kind];
