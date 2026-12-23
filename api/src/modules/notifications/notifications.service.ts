import { Prisma } from "../../generated/prisma/client";
import type { Role } from "../../generated/prisma/enums";
import { notificationNotFound } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { cutoffOf, countUnread, scopeSql } from "./notifications.scope";
import { type NotificationDto, toNotificationDto } from "./notifications.view";

// Đọc / đánh dấu đã đọc thông báo của CHÍNH người dùng (design 2). Mọi câu có `user_id = :me`:
// thông báo của người khác không bao giờ lộ, kể cả việc nó có tồn tại hay không (BR-06).

export type Viewer = { id: number; role: Role };

export const list = async (
  viewer: Viewer,
  query: { cursor?: number | undefined; limit: number },
): Promise<{ items: NotificationDto[]; nextCursor: number | null }> => {
  const after = query.cursor === undefined ? Prisma.empty : Prisma.sql`AND n.id < ${query.cursor}`;
  // Lấy dư một dòng để biết còn trang sau. Chỉ lấy id từ câu có phạm vi rồi đọc dòng bằng ORM.
  const ids = await prisma.$queryRaw<Array<{ id: number }>>`
    SELECT n.id AS id FROM notifications n
    WHERE n.user_id = ${viewer.id} AND n.created_at >= ${cutoffOf()} ${after}
    ${scopeSql(viewer.role)}
    ORDER BY n.id DESC LIMIT ${query.limit + 1}`;
  const wanted = ids.map((r) => Number(r.id));
  const hasMore = wanted.length > query.limit;
  const pageIds = hasMore ? wanted.slice(0, query.limit) : wanted;
  const rows =
    pageIds.length === 0
      ? []
      : await prisma.notification.findMany({
          where: { id: { in: pageIds }, userId: viewer.id },
          orderBy: { id: "desc" },
        });
  const last = rows[rows.length - 1];
  return {
    items: rows.map(toNotificationDto),
    nextCursor: hasMore && last ? last.id : null,
  };
};

export const unreadCount = async (viewer: Viewer): Promise<{ count: number }> => ({
  count: await countUnread(viewer.id, viewer.role),
});

// Idempotent: đã đọc từ trước vẫn 200 (readAt giữ nguyên). Chỉ kiểm quyền sở hữu, KHÔNG lọc phạm vi.
export const markRead = async (
  viewer: Viewer,
  id: number,
): Promise<{ id: number; readAt: string; unreadCount: number }> => {
  const now = new Date();
  const { count } = await prisma.notification.updateMany({
    where: { id, userId: viewer.id, readAt: null },
    data: { readAt: now },
  });
  let readAt = now;
  if (count === 0) {
    const row = await prisma.notification.findFirst({
      where: { id, userId: viewer.id },
      select: { readAt: true },
    });
    if (!row) throw notificationNotFound();
    readAt = row.readAt ?? now;
  }
  return {
    id,
    readAt: readAt.toISOString(),
    unreadCount: await countUnread(viewer.id, viewer.role),
  };
};

// Một câu autocommit; không lọc phạm vi nên dòng đang bị ẩn cũng thành đã đọc (vô hại)
export const markAllRead = async (
  viewer: Viewer,
  upToId: number | undefined,
): Promise<{ updated: number; unreadCount: number }> => {
  const { count } = await prisma.notification.updateMany({
    where: {
      userId: viewer.id,
      readAt: null,
      ...(upToId === undefined ? {} : { id: { lte: upToId } }),
    },
    data: { readAt: new Date() },
  });
  return { updated: count, unreadCount: await countUnread(viewer.id, viewer.role) };
};
