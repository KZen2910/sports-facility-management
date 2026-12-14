import type { User } from "../../generated/prisma/client";
import type { EmailKind } from "./events";

// Nhóm email và tuỳ chọn nhận (account-tabs design 9.3, BR-13, BR-14). Bảng có kiểu: thêm EmailKind
// mới mà quên xếp nhóm thì lỗi biên dịch.
// "security" (OTP, báo đã đổi mật khẩu – forgot-password-otp, BR-09, BR-11) luôn bắt buộc và KHÔNG nằm
// trong EMAIL_GROUPS nên không hiện ở tab Thông báo.
export type EmailGroup = "bookingConfirmation" | "selfCancellation" | "venueChanges" | "security";

export const EMAIL_GROUPS: readonly Exclude<EmailGroup, "security">[] = [
  "bookingConfirmation",
  "selfCancellation",
  "venueChanges",
];

export const EMAIL_GROUP_OF: { [K in EmailKind]: EmailGroup } = {
  BOOKING_CONFIRMED: "bookingConfirmation",
  SERIES_CONFIRMED: "bookingConfirmation",
  BOOKING_CANCELLED_BY_CUSTOMER: "selfCancellation",
  SERIES_CANCELLED_BY_CUSTOMER: "selfCancellation",
  BOOKING_CANCELLED_BY_ADMIN: "venueChanges",
  SERIES_CANCELLED_BY_ADMIN: "venueChanges",
  BOOKING_RESCHEDULED: "venueChanges",
  CUSTOMER_BOOKINGS_CANCELLED: "venueChanges",
  PASSWORD_RESET_CODE: "security",
  PASSWORD_CHANGED: "security",
};

// Nhóm tắt được ↔ cột users. Nhóm không có ở đây = bắt buộc (venueChanges). [Q16]
export const OPTIONAL_GROUP_COLUMN = {
  bookingConfirmation: "notifyBookingConfirmed",
  selfCancellation: "notifySelfCancelled",
} as const satisfies Partial<Record<EmailGroup, keyof User>>;

export type OptionalEmailGroup = keyof typeof OPTIONAL_GROUP_COLUMN;

export const isOptionalGroup = (group: EmailGroup): group is OptionalEmailGroup =>
  group in OPTIONAL_GROUP_COLUMN;

// Tuỳ chọn của người nhận lúc dựng thư: true = nhận
export type RecipientPrefs = Partial<Record<OptionalEmailGroup, boolean>> | null | undefined;

// Tắt nhóm tắt được → bỏ thư. Nhóm bắt buộc, hoặc thiếu thông tin tuỳ chọn → luôn gửi.
export const isOptedOut = (kind: EmailKind, prefs: RecipientPrefs): boolean => {
  const group = EMAIL_GROUP_OF[kind];
  if (!isOptionalGroup(group)) return false;
  return prefs?.[group] === false;
};

export const OPT_OUT_NOTE = "Bạn có thể tắt loại email này trong Hồ sơ → Thông báo";
