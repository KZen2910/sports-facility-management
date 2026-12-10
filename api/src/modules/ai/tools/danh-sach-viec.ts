import { z } from "zod";
import { TaskStatus } from "../../../generated/prisma/enums";
import { MAX_INT_ID } from "../../../lib/commonSchemas";
import { getBoard } from "../../tasks/tasks.service";
import type { BoardTaskView } from "../../tasks/tasks.view";
import {
  TASK_COLUMN_LABEL,
  assertActor,
  attachmentLabel,
  capRows,
  formatDueVn,
  isOverdue,
} from "./mcp-format";
import { cumParam, venueIdOfSlug } from "./mcp-venues";
import { defineTool } from "./tool";

// danh_sach_viec (design mcp-server 5.2, US-04, BR-05): tóm tắt Kanban theo cột, lọc cụm / người làm /
// quá hạn. Dùng đúng getBoard của /admin/tasks; cột Xong chỉ lấy 20 việc gần nhất; tối đa 50 việc.

const DONE_LIMIT = 20;
const ID_MSG = "nguoi_lam_id phải là số nguyên dương lấy từ danh_sach_nhan_vien";

const input = z.strictObject({
  cum: cumParam.optional(),
  nguoi_lam_id: z
    .number()
    .int(ID_MSG)
    .min(1, ID_MSG)
    .max(MAX_INT_ID, ID_MSG)
    .optional()
    .describe("Chỉ lấy việc của người này (mã lấy từ danh_sach_nhan_vien)"),
  chi_qua_han: z.boolean().optional().describe("true: chỉ việc đã quá hạn, chưa Xong"),
});

const line = (t: BoardTaskView, now: Date) => ({
  id: t.id,
  tieu_de: t.title,
  cot: TASK_COLUMN_LABEL[t.status],
  nguoi_lam: t.assignee?.name ?? null,
  han: t.dueAt === null ? null : formatDueVn(new Date(t.dueAt)),
  qua_han: isOverdue(t.dueAt, t.status, now),
  gan_voi: attachmentLabel(t.attachment),
});

export const danhSachViec = defineTool({
  name: "danh_sach_viec",
  description:
    "Tóm tắt bảng công việc theo cột (Mới, Đã giao, Đang làm, Xong): số việc mỗi cột và danh sách việc (tối " +
    "đa 50, cột Xong chỉ 20 việc gần nhất). Lọc theo cụm, người làm, chỉ quá hạn. " +
    "Sửa / xoá / kéo thả việc làm trên web: /admin/tasks",
  audience: "admin",
  effect: "read",
  input,
  run: async (args, ctx) => {
    assertActor(ctx.actor, "admin");
    const venueId = args.cum === undefined ? undefined : await venueIdOfSlug(args.cum);
    const { data } = await getBoard(
      {
        venueId,
        assigneeId: args.nguoi_lam_id,
        due: args.chi_qua_han === true ? "overdue" : undefined,
        doneLimit: DONE_LIMIT,
      },
      ctx.now,
    );
    const ordered = [
      TaskStatus.NEW,
      TaskStatus.ASSIGNED,
      TaskStatus.IN_PROGRESS,
      TaskStatus.DONE,
    ].flatMap((status) => data.columns[status].map((t) => line(t, ctx.now)));
    const { rows, extra } = capRows(ordered);
    return {
      data: {
        so_viec: {
          moi: data.counts.NEW,
          da_giao: data.counts.ASSIGNED,
          dang_lam: data.counts.IN_PROGRESS,
          xong: data.counts.DONE,
        },
        viec: rows,
        ...extra,
      },
      effects: { links: [{ type: "path", href: "/admin/tasks", label: "Mở bảng công việc" }] },
    };
  },
});
