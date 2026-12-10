import { z } from "zod";
import { TaskStatus } from "../../../generated/prisma/enums";
import { AppError } from "../../../lib/errors";
import { MAX_INT_ID } from "../../../lib/commonSchemas";
import { transitionTask } from "../../tasks/tasks.write.service";
import { assertActor, myTaskLine } from "./mcp-format";
import { ToolError, defineTool } from "./tool";

// cap_nhat_viec (GHI, design mcp-server 5.2, US-03, ADR-0024): chuyển trạng thái việc của CHÍNH nhân
// viên qua transitionTask (đã kiểm assignee_id = userId, phiên bản, bước chuyển hợp lệ, khoá task_boards).
// `phien_ban` lấy từ viec_cua_toi: AI gọi lặp cùng phiên bản nhận TASK_CHANGED, không chuyển hai bước.

const STATUS = {
  da_giao: TaskStatus.ASSIGNED,
  dang_lam: TaskStatus.IN_PROGRESS,
  xong: TaskStatus.DONE,
};

const MSG = {
  id: "viec_id phải là số nguyên dương lấy từ viec_cua_toi",
  version: "phien_ban phải là số nguyên từ 0 trở lên, lấy từ viec_cua_toi",
  status: "trang_thai chỉ nhận da_giao, dang_lam hoặc xong",
};

const input = z.strictObject({
  viec_id: z
    .number()
    .int(MSG.id)
    .min(1, MSG.id)
    .max(MAX_INT_ID, MSG.id)
    .describe("Mã việc, lấy từ viec_cua_toi"),
  trang_thai: z
    .enum(["da_giao", "dang_lam", "xong"], { error: MSG.status })
    .describe("Trạng thái mới: da_giao, dang_lam hoặc xong"),
  phien_ban: z
    .number()
    .int(MSG.version)
    .min(0, MSG.version)
    .max(MAX_INT_ID, MSG.version)
    .describe("Phiên bản hiện tại của việc, lấy từ viec_cua_toi"),
});

export const capNhatViec = defineTool({
  name: "cap_nhat_viec",
  description:
    "Chuyển trạng thái MỘT việc của bạn (da_giao, dang_lam, xong). Cần id và phien_ban lấy từ viec_cua_toi. " +
    "Chỉ đổi được việc của chính bạn. Có ghi dữ liệu: hãy hỏi người dùng xác nhận trước khi gọi.",
  audience: "staff",
  effect: "write",
  input,
  run: async (args, ctx) => {
    const userId = assertActor(ctx.actor, "staff");
    try {
      const task = await transitionTask(
        args.viec_id,
        { version: args.phien_ban, status: STATUS[args.trang_thai] },
        userId,
      );
      return {
        data: myTaskLine(task, ctx.now),
        effects: { links: [{ type: "path", href: "/staff/tasks", label: "Mở Việc của tôi" }] },
      };
    } catch (err) {
      // Câu của Kanban nhắc "bảng đã được tải lại": không đúng với MCP, đổi sang câu hợp ngữ cảnh
      if (err instanceof AppError && err.code === "TASK_NOT_FOUND") {
        throw new ToolError("TASK_NOT_FOUND", "Không tìm thấy công việc");
      }
      if (err instanceof AppError && err.code === "TASK_CHANGED") {
        throw new ToolError(
          "TASK_CHANGED",
          "Công việc vừa được người khác cập nhật, hãy xem lại việc của tôi",
        );
      }
      throw err;
    }
  },
});
