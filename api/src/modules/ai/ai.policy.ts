import { CANCEL_NOTICE_HOURS } from "../bookings/booking.cancel.rules";
import { CHECK_IN_OPENS_BEFORE_MINUTES } from "../bookings/booking.checkin.rules";
import {
  MAX_DAYS_AHEAD,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  UPCOMING_BOOKING_LIMIT,
} from "../bookings/booking.schema";
import {
  ACTIVE_RECURRING_LIMIT,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
} from "../recurring/recurring.schema";

// Nội dung tool `chinh_sach` (design ai-assistant 3.3, TQ-1): chữ chính sách dựng từ HẰNG SỐ đang chạy
// ở API, nên đổi luật thì chữ đổi theo. Câu chữ có thể khác answers/script.ts của web, nhưng số liệu
// luôn khớp (test kiểm các con số có mặt trong chữ). Chữ thuần: không Markdown, không HTML.

export const POLICY_TOPICS = [
  "huy_don",
  "dat_san",
  "dinh_ky",
  "check_in_qr",
  "thanh_toan",
  "lien_he",
  "bao_mat",
] as const;
export type PolicyTopic = (typeof POLICY_TOPICS)[number];

// Bản sao ALLOWED_HREFS của web (web/src/features/chat-widget/links.ts, BR-07). Web kiểm lại lúc chạy;
// test ai.policy.test.ts so hai danh sách nên sửa một bên phải sửa bên kia.
export const ALLOWED_HREFS = [
  "/venues",
  "/account/bookings",
  "/chinh-sach-huy-don",
  "/dieu-khoan-su-dung",
  "/chinh-sach-bao-mat",
  "/chinh-sach-bao-mat#lien-he",
  "/staff/scan",
  "/staff/tasks",
  "/staff/inbox",
  "/admin/pricing",
  "/admin/tasks",
] as const;

export type PolicyConstants = {
  cancelNoticeHours: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  maxDaysAhead: number;
  upcomingLimit: number;
  recurringMinWeeks: number;
  recurringMaxWeeks: number;
  activeRecurringLimit: number;
  checkInOpensBeforeMinutes: number;
};

export const CURRENT_POLICY_CONSTANTS: PolicyConstants = {
  cancelNoticeHours: CANCEL_NOTICE_HOURS,
  minDurationMinutes: MIN_DURATION_MINUTES,
  maxDurationMinutes: MAX_DURATION_MINUTES,
  maxDaysAhead: MAX_DAYS_AHEAD,
  upcomingLimit: UPCOMING_BOOKING_LIMIT,
  recurringMinWeeks: RECURRING_MIN_WEEKS,
  recurringMaxWeeks: RECURRING_MAX_WEEKS,
  activeRecurringLimit: ACTIVE_RECURRING_LIMIT,
  checkInOpensBeforeMinutes: CHECK_IN_OPENS_BEFORE_MINUTES,
};

export type PolicyEntry = { text: string; href: (typeof ALLOWED_HREFS)[number]; label: string };

const hours = (minutes: number): string => `${minutes / 60}`;

export const buildPolicies = (
  c: PolicyConstants = CURRENT_POLICY_CONSTANTS,
): Record<PolicyTopic, PolicyEntry> => ({
  huy_don: {
    text:
      `Khách tự huỷ đơn được khi còn ít nhất ${c.cancelNoticeHours} giờ trước giờ chơi (tính theo giờ Việt Nam). ` +
      "Quá hạn thì không tự huỷ được, bạn hãy liên hệ nhân viên. Đơn đã check-in thì không huỷ được. " +
      "Không thu phí huỷ.",
    href: "/chinh-sach-huy-don",
    label: "Xem chính sách huỷ đơn",
  },
  dat_san: {
    text:
      `Mỗi đơn đặt từ ${hours(c.minDurationMinutes)} đến ${hours(c.maxDurationMinutes)} giờ, theo mốc 30 phút, ` +
      `từ hôm nay đến ${c.maxDaysAhead} ngày tới. Mỗi khách có tối đa ${c.upcomingLimit} đơn một lần sắp tới. ` +
      "Giá tính theo bảng giá của từng sân. Bạn cần đăng nhập để đặt sân.",
    href: "/venues",
    label: "Tìm sân",
  },
  dinh_ky: {
    text:
      `Đặt định kỳ hằng tuần: cùng thứ, cùng giờ, từ ${c.recurringMinWeeks} đến ${c.recurringMaxWeeks} tuần liên tiếp, ` +
      `buổi đầu trong vòng ${c.maxDaysAhead} ngày tới. Nếu có buổi trùng giờ thì không tạo buổi nào. ` +
      `Mỗi khách có tối đa ${c.activeRecurringLimit} chuỗi đang hoạt động. Đặt định kỳ làm ở trang đặt sân.`,
    href: "/venues",
    label: "Tìm sân",
  },
  check_in_qr: {
    text:
      "Khi đến sân, bạn mở mục Đơn của tôi, bấm nút Mã check-in và đưa mã QR cho nhân viên quét. " +
      `Check-in mở trước giờ chơi ${c.checkInOpensBeforeMinutes} phút.`,
    href: "/account/bookings",
    label: "Mở Đơn của tôi",
  },
  thanh_toan: {
    text:
      "Bạn thanh toán tại sân, hiện chưa có thanh toán online và không thu phí huỷ. " +
      "Các điều khoản chung xem trong trang Điều khoản sử dụng.",
    href: "/dieu-khoan-su-dung",
    label: "Xem điều khoản sử dụng",
  },
  lien_he: {
    text:
      "Địa chỉ và giờ mở cửa bạn xem trên trang từng cụm sân. Góp ý hoặc hỏi về dữ liệu cá nhân, " +
      "bạn xem mục Liên hệ trong Chính sách bảo mật.",
    href: "/chinh-sach-bao-mat#lien-he",
    label: "Mục Liên hệ",
  },
  bao_mat: {
    text:
      "Hệ thống chỉ lưu thông tin cần để đặt sân. Câu hỏi bạn gửi cho trợ lý AI được chuyển tới Anthropic " +
      "để xử lý và không được lưu trên máy chủ của sân. Chi tiết xem trong Chính sách bảo mật.",
    href: "/chinh-sach-bao-mat",
    label: "Xem chính sách bảo mật",
  },
});

export const policyOf = (topic: PolicyTopic): PolicyEntry => buildPolicies()[topic];
