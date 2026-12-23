import type { Prisma } from "../../../generated/prisma/client";

// Dữ liệu đã nạp cho từng loại email (event.load.ts dựng, templates/render.ts dùng). Chỉ gồm thông
// tin được phép đưa vào thư (BR-08): email + trạng thái tài khoản của khách chủ đơn, thông tin
// đơn, tên + địa chỉ cụm, lý do huỷ (sự kiện 5–7). KHÔNG có họ tên khách (lời chào "Chào bạn," – M-2),
// tên / id Quản lý, SĐT, userId.

// Mã QR đã tạo cho một đơn (checkInQr.ts): `cid` trỏ tới ảnh đính kèm inline, `code` là mã chữ
export type QrEntry = { bookingId: number; cid: string; code: string };

export type Money = Prisma.Decimal | string | number;

export type Recipient = {
  email: string;
  // users.id chủ đơn: CHỈ làm khoá hạn mức theo tài khoản (recipientGuard), không đưa vào thư
  userId: number;
  // users.is_active lúc dựng thư: false → thư báo huỷ không có link "Xem đơn của tôi" [Q-QA-04]
  isActive: boolean;
  // Tuỳ chọn nhận email (account-tabs BR-14); chỉ dispatcher dùng, không vào thư
  // null: thư bảo mật (OTP, đã đổi mật khẩu) không có tuỳ chọn tắt
  prefs: { bookingConfirmation: boolean; selfCancellation: boolean } | null;
};

export type Place = {
  venueName: string;
  venueAddress: string;
  courtName: string;
  sportName: string;
};

export type BookingInfo = Place & {
  id: number;
  startAt: Date;
  endAt: Date;
  totalPrice: Money;
};

// Buổi của chuỗi: k = thứ tự theo startAt trong MỌI buổi của chuỗi, n = weeks
export type SessionInfo = {
  id: number;
  startAt: Date;
  endAt: Date;
  totalPrice: Money;
  k: number;
  n: number;
};

export type SeriesInfo = Place & {
  id: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  weeks: number;
};

export type SeriesPosition = { k: number; n: number };

export type EmailData =
  | { kind: "BOOKING_CONFIRMED"; recipient: Recipient; booking: BookingInfo; createdAt: Date }
  | { kind: "SERIES_CONFIRMED"; recipient: Recipient; series: SeriesInfo; sessions: SessionInfo[] }
  | {
      kind: "BOOKING_CANCELLED_BY_CUSTOMER";
      recipient: Recipient;
      booking: BookingInfo;
      cancelledAt: Date;
      position: SeriesPosition | null;
    }
  | {
      kind: "SERIES_CANCELLED_BY_CUSTOMER";
      recipient: Recipient;
      series: SeriesInfo;
      sessions: SessionInfo[];
      // Buổi còn dưới 24 giờ, vẫn giữ (AC-03.2)
      kept: Array<{ startAt: Date; endAt: Date }>;
      cancelledAt: Date;
    }
  | {
      kind: "BOOKING_CANCELLED_BY_ADMIN";
      recipient: Recipient;
      booking: BookingInfo;
      reason: string;
      position: SeriesPosition | null;
    }
  | {
      kind: "SERIES_CANCELLED_BY_ADMIN";
      recipient: Recipient;
      series: SeriesInfo;
      sessions: SessionInfo[];
      reason: string;
    }
  | {
      kind: "CUSTOMER_BOOKINGS_CANCELLED";
      recipient: Recipient;
      bookings: BookingInfo[];
      reason: string;
    }
  | {
      // Đơn đã đổi lịch (admin-calendar-dnd 2.7): `before` = chỗ ban đầu của nhóm lần dời,
      // `booking` = trạng thái hiện tại của đơn
      kind: "BOOKING_RESCHEDULED";
      recipient: Recipient;
      booking: BookingInfo;
      before: { courtName: string; startAt: Date; endAt: Date; totalPrice: Money };
    }
  // Quên mật khẩu bằng OTP (ADR-0031). `code` là mã RÕ, chỉ dùng để dựng thân thư; `expiresAt` = expires_at của dòng mã
  | { kind: "PASSWORD_RESET_CODE"; recipient: Recipient; code: string; expiresAt: Date }
  | { kind: "PASSWORD_CHANGED"; recipient: Recipient; changedAt: Date };
