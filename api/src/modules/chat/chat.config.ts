// Hằng số của chat với nhân viên (design live-chat, Q2 / Q3 / Q7 / Q9 / Q11). Đổi quy tắc chỉ cần
// đổi file này (và dòng tương ứng ở trang chính sách bảo mật, test legal/pages kiểm số 90 ngày).

export const CHAT_MAX_TEXT = 1000; // BR-09: ký tự (UTF-16) của một tin sau khi trim
export const CHAT_SUMMARY_MAX_ITEMS = 5; // BR-03 / Q11: tối đa 5 câu hỏi bot
export const CHAT_SUMMARY_ITEM_MAX = 200;
export const CHAT_MAX_NEW_PER_DAY = 5; // BR-06 / Q2: cuộc mới / 24 giờ / khách
export const CHAT_INACTIVE_HOURS = 24; // BR-06 / Q3: không có tin chữ mới thì tự kết thúc
export const CHAT_HISTORY_DAYS = 30; // BR-15: khách xem lại cuộc đã kết thúc
export const CHAT_RETENTION_DAYS = 90; // BR-15 / Q9: xoá hẳn sau khi kết thúc
export const CHAT_DEMO_RETENTION_HOURS = 24; // BR-19 / Q8: cuộc của tài khoản demo
export const CHAT_MESSAGES_PAGE = 30; // BR-16
export const CHAT_MESSAGES_MAX_LIMIT = 50;
export const CHAT_INBOX_PAGE_SIZE = 20; // BR-16
export const CHAT_HISTORY_PAGE_SIZE = 20;
export const CHAT_LAST_MESSAGE_PREVIEW = 80; // AC-05.1
export const CHAT_VENUE_LIST_MAX = 50;

// Rate limit (BR-09 / Q7): theo tài khoản, cửa sổ cố định
export const CHAT_SEND_WINDOW_MS = 60_000;
export const CHAT_CUSTOMER_SEND_PER_MIN = 10;
export const CHAT_STAFF_SEND_PER_MIN = 30;
export const CHAT_TYPING_PER_MIN = 30;
export const CHAT_STREAM_PER_MIN = 20;
export const CHAT_USER_PER_15_MIN = 900; // nhân viên / Quản lý
export const CHAT_CUSTOMER_PER_15_MIN = 300; // khách hàng (T-5)
export const CHAT_IP_PER_15_MIN = 3000;

// "Đang gõ": bỏ qua nếu cùng người báo trong khoảng này
export const CHAT_TYPING_THROTTLE_MS = 2000;

// SSE (design 2.3)
// Hạn mức luồng (5 / tài khoản, 1000 / tiến trình), heartbeat 20 giây, xoay 90 giây: lib/realtime/hub.ts
export const CHAT_CATCH_UP_LIMIT = 200;
export const CHAT_CATCH_UP_SKEW_MS = 5000;

// Job dọn dẹp (design 2.7)
export const CHAT_MAINTENANCE_INTERVAL_MS = 10 * 60_000;
export const CHAT_MAINTENANCE_CLOSE_BATCH = 200;
export const CHAT_MAINTENANCE_DELETE_BATCH = 500;

export const HOUR_MS = 60 * 60_000;
export const DAY_MS = 24 * HOUR_MS;
