import type { Notification } from "../../generated/prisma/client";
import type { NotificationType } from "../../generated/prisma/enums";

// DTO dùng chung cho REST và SSE (design 2). KHÔNG có userId, ref, venueId, taskId.
export type NotificationDto = {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
};

export const toNotificationDto = (
  row: Pick<Notification, "id" | "type" | "title" | "body" | "href" | "createdAt" | "readAt">,
): NotificationDto => ({
  id: row.id,
  type: row.type,
  title: row.title,
  body: row.body,
  href: row.href,
  createdAt: row.createdAt.toISOString(),
  readAt: row.readAt ? row.readAt.toISOString() : null,
});
