import { Prisma } from "../../generated/prisma/client";
import type { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { NOTIFICATION_RETENTION_MS } from "./notifications.config";

// Phạm vi khi đọc (design 2.5, BR-03, ADR-0011): danh sách và bộ đếm dùng CHUNG một điều kiện, đọc lại
// `staff_venues` và `tasks` ở mỗi request. Chỉ ĐỌC, không ghi, không khoá (bất biến (b) của ADR-0013).
//   - Nhân viên: dòng có venue_id chỉ hiện khi (user, venue) vẫn còn trong staff_venues
//   - mọi vai trò: dòng có task_id chỉ hiện khi việc còn và vẫn giao cho người đó
// Câu đánh dấu đã đọc KHÔNG dùng phạm vi này (chỉ kiểm quyền sở hữu, AC-02.4).

const venueScope = Prisma.sql`AND (n.venue_id IS NULL OR EXISTS (
  SELECT 1 FROM staff_venues sv WHERE sv.user_id = n.user_id AND sv.venue_id = n.venue_id))`;

const taskScope = Prisma.sql`AND (n.task_id IS NULL OR EXISTS (
  SELECT 1 FROM tasks t WHERE t.id = n.task_id AND t.assignee_id = n.user_id))`;

export const scopeSql = (role: Role): Prisma.Sql =>
  role === "STAFF" ? Prisma.sql`${venueScope} ${taskScope}` : taskScope;

// Mốc 30 ngày (dòng cũ hơn không hiện dù job dọn chưa chạy tới)
export const cutoffOf = (now: Date = new Date()): Date =>
  new Date(now.getTime() - NOTIFICATION_RETENTION_MS);

type CountRow = { c: bigint | number };

export const countUnread = async (userId: number, role: Role): Promise<number> => {
  const rows = await prisma.$queryRaw<CountRow[]>`
    SELECT COUNT(*) AS c FROM notifications n
    WHERE n.user_id = ${userId} AND n.read_at IS NULL AND n.created_at >= ${cutoffOf()}
    ${scopeSql(role)}`;
  return Number(rows[0]?.c ?? 0);
};
