// Mọi query thông báo có key bắt đầu bằng "notifications": đăng xuất / đổi phiên (startSession) xoá hết
// theo key này (không để người sau thấy thông báo của người trước).
export const NOTIFICATIONS_KEY = ["notifications"] as const;
export const notificationKeys = {
  all: NOTIFICATIONS_KEY,
  unread: () => [...NOTIFICATIONS_KEY, "unread"] as const,
  list: () => [...NOTIFICATIONS_KEY, "list"] as const,
};
