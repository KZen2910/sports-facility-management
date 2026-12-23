// Hằng số của thông báo trong web (design notification-center, ADR-0042)

// Giữ 30 ngày (BR-07, Q3): câu đọc lọc theo hằng số này, job dọn xoá theo hằng số này
export const NOTIFICATION_RETENTION_DAYS = 30;
export const NOTIFICATION_RETENTION_MS = NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;

// Phân trang con trỏ
export const NOTIFICATIONS_PAGE_DEFAULT = 20;
export const NOTIFICATIONS_PAGE_MAX = 50;

// Đánh dấu đã đọc: 120 lần / phút / tài khoản (BR-13), PATCH và read-all dùng chung bộ đếm
export const NOTIFICATIONS_READ_LIMIT = 120;
export const NOTIFICATIONS_READ_WINDOW_MS = 60_000;

// Mọi request /api/notifications: 600 lần / 15 phút / tài khoản (mỗi tab hỏi số chưa đọc mỗi 60 giây)
export const NOTIFICATIONS_ACCOUNT_LIMIT = 600;
export const NOTIFICATIONS_ACCOUNT_WINDOW_MS = 15 * 60_000;
