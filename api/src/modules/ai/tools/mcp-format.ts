import { z } from "zod";
import { TaskStatus } from "../../../generated/prisma/enums";
import { formatDate } from "../../../lib/vnFormat";
import { isRealDateString, vietnamDateString } from "../../../utils/time";
import type { TaskAttachment } from "../../tasks/tasks.view";
import { MSG } from "./schemas";
import { ToolError } from "./tool";
import { hhmmOf } from "./vn-time";

// Phần dùng chung của các tool chỉ có trong MCP (bước 25, design mcp-server 5.2): cắt tối đa 50 dòng,
// nhãn tiếng Việt, định dạng ngày giờ VN. Không import Express, không đọc DB.

export const MCP_MAX_ROWS = 50;

// Cắt tối đa `max` dòng; cắt thì kèm `con_lai` và `ghi_chu` (BR-06). Không cắt → object rỗng.
export const capRows = <T>(
  rows: readonly T[],
  max: number = MCP_MAX_ROWS,
): { rows: T[]; extra: { con_lai?: number; ghi_chu?: string } } => {
  if (rows.length <= max) return { rows: [...rows], extra: {} };
  const rest = rows.length - max;
  return {
    rows: rows.slice(0, max),
    extra: { con_lai: rest, ghi_chu: `còn ${rest} dòng, hãy thu hẹp bộ lọc` },
  };
};

// Ngày thật dạng yyyy-MM-dd (không kiểm khoảng: tool tự kiểm theo `ctx.now`)
export const dateParam = (what: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: MSG.dateFormat, abort: true })
    .refine((v) => isRealDateString(v), { message: MSG.dateFormat, abort: true })
    .describe(`${what}, dạng yyyy-MM-dd (giờ Việt Nam)`);

export const TASK_COLUMN_LABEL: Readonly<Record<TaskStatus, string>> = {
  [TaskStatus.NEW]: "Mới",
  [TaskStatus.ASSIGNED]: "Đã giao",
  [TaskStatus.IN_PROGRESS]: "Đang làm",
  [TaskStatus.DONE]: "Xong",
};

// "09/12/2026 17:00" (giờ VN)
export const formatDueVn = (at: Date): string => `${formatDate(at)} ${hhmmOf(at)}`;

export const todayVn = (now: Date): string => vietnamDateString(now);

// Gắn kèm của việc: "Sân 3 – Cụm ABC" hoặc "Đơn #123"; không gắn → null
export const attachmentLabel = (a: TaskAttachment | null): string | null => {
  if (a === null) return null;
  if (a.type === "BOOKING") return `Đơn #${a.booking.id}`;
  return `${a.court.name} – ${a.venue.name}`;
};

// Quá hạn: có hạn, hạn < bây giờ, chưa Xong (tasks BR-09, cùng định nghĩa due=overdue)
export const isOverdue = (dueAt: Date | string | null, status: TaskStatus, now: Date): boolean =>
  dueAt !== null && status !== TaskStatus.DONE && new Date(dueAt).getTime() < now.getTime();

// Tool chỉ dành cho một vai trò: phòng thủ chiều sâu (mcp.server đã chặn bằng FORBIDDEN trước khi gọi)
export const assertActor = <K extends "staff" | "admin">(
  actor: { kind: string; userId?: number },
  kind: K,
): number => {
  if (actor.kind !== kind || actor.userId === undefined) {
    throw new ToolError("FORBIDDEN", "Không có quyền dùng công cụ này");
  }
  return actor.userId;
};

// Một việc ở dạng gọn cho nhân viên (viec_cua_toi, cap_nhat_viec). Không mô tả, không người tạo.
export const myTaskLine = (
  task: {
    id: number;
    version: number;
    title: string;
    status: TaskStatus;
    dueAt: string | null;
    attachment: TaskAttachment | null;
  },
  now: Date,
) => ({
  id: task.id,
  phien_ban: task.version,
  tieu_de: task.title,
  trang_thai: TASK_COLUMN_LABEL[task.status],
  han: task.dueAt === null ? null : formatDueVn(new Date(task.dueAt)),
  qua_han: isOverdue(task.dueAt, task.status, now),
  gan_voi: attachmentLabel(task.attachment),
});
