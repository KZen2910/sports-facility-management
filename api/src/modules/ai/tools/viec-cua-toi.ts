import { z } from "zod";
import { getMyTasks } from "../../tasks/tasks.service";
import { assertActor, myTaskLine } from "./mcp-format";
import { defineTool } from "./tool";

// viec_cua_toi (design mcp-server 5.2, US-03): việc đang giao cho CHÍNH nhân viên (getMyTasks, theo
// người làm). Đã giao / Đang làm + tối đa 10 việc Xong mới nhất. Không tham số: danh tính từ token.

const DONE_MAX = 10;

export const viecCuaToi = defineTool({
  name: "viec_cua_toi",
  description:
    "Các công việc đang giao cho bạn: Đã giao, Đang làm và tối đa 10 việc Xong gần nhất. Mỗi việc có id, " +
    "phien_ban (dùng khi cập nhật), tiêu đề, hạn, nhãn quá hạn, sân / đơn gắn kèm.",
  audience: "staff",
  effect: "read",
  input: z.strictObject({}),
  run: async (_args, ctx) => {
    const userId = assertActor(ctx.actor, "staff");
    const { data } = await getMyTasks(userId, ctx.now);
    return {
      data: {
        da_giao: data.ASSIGNED.map((t) => myTaskLine(t, ctx.now)),
        dang_lam: data.IN_PROGRESS.map((t) => myTaskLine(t, ctx.now)),
        xong: data.DONE.slice(0, DONE_MAX).map((t) => myTaskLine(t, ctx.now)),
      },
      effects: { links: [{ type: "path", href: "/staff/tasks", label: "Mở Việc của tôi" }] },
    };
  },
});
