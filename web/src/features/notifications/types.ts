// Kiểu dữ liệu thông báo trong web (notification-center design 2, 3). DTO dùng chung cho REST và SSE.

export const NOTIFICATION_TYPES = [
  "BOOKING_CREATED",
  "SERIES_CREATED",
  "BOOKING_CANCELLED",
  "SERIES_CANCELLED",
  "BOOKING_CANCELLED_BY_ADMIN",
  "SERIES_CANCELLED_BY_ADMIN",
  "CUSTOMER_BOOKINGS_CANCELLED",
  "BOOKING_RESCHEDULED",
  "TASK_ASSIGNED",
  "TASK_UPDATED",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type NotificationDto = {
  id: number;
  type: NotificationType;
  /** Văn bản tiếng Việt máy chủ dựng sẵn lúc tạo (≤ 120 ký tự). */
  title: string;
  /** ≤ 300 ký tự. */
  body: string;
  /** Đường dẫn tương đối trong web; vẫn phải kiểm `isSafeHref` trước khi điều hướng. */
  href: string;
  /** ISO UTC. */
  createdAt: string;
  /** ISO UTC; null = chưa đọc. */
  readAt: string | null;
};

export type NotificationsPage = { items: NotificationDto[]; nextCursor: number | null };

export type MarkReadResult = { id: number; readAt: string; unreadCount: number };
export type MarkAllReadResult = { updated: number; unreadCount: number };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export const isNotificationType = (v: unknown): v is NotificationType =>
  typeof v === "string" && (NOTIFICATION_TYPES as readonly string[]).includes(v);

/** Kiểm đủ trường và kiểu của một thông báo (không tin dữ liệu ngoài, kể cả luồng SSE). */
export function isNotificationDto(v: unknown): v is NotificationDto {
  return (
    isObject(v) &&
    typeof v.id === "number" &&
    Number.isInteger(v.id) &&
    isNotificationType(v.type) &&
    typeof v.title === "string" &&
    typeof v.body === "string" &&
    typeof v.href === "string" &&
    typeof v.createdAt === "string" &&
    (v.readAt === null || typeof v.readAt === "string")
  );
}
