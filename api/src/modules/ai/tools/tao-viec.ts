import { z } from "zod";
import { AppError } from "../../../lib/errors";
import { MAX_INT_ID } from "../../../lib/commonSchemas";
import { createTask } from "../../tasks/tasks.write.service";
import { createBodySchema } from "../../tasks/tasks.schema";
import { TASK_COLUMN_LABEL, assertActor, dateParam } from "./mcp-format";
import { ToolError, defineTool } from "./tool";
import { toInstant } from "./vn-time";

// tao_viec (GHI, design mcp-server 5.2, US-05, ADR-0024): tạo việc qua ĐÚNG createBodySchema và createTask
// của Kanban (cột Mới / Đã giao, vào đầu cột, kiểm cụm người làm, giới hạn 500, quy tắc demo). Người tạo
// luôn là chủ token. Tham số tiếng Việt → đổi sang CreateBody; không có tham số userId / createdBy.

const ID_MSG = "phải là số nguyên dương";
const id = (what: string) =>
  z
    .number()
    .int(`${what} ${ID_MSG}`)
    .min(1, `${what} ${ID_MSG}`)
    .max(MAX_INT_ID, `${what} ${ID_MSG}`);

const input = z.strictObject({
  tieu_de: z.string().describe("Tiêu đề việc, 3–120 ký tự"),
  mo_ta: z.string().optional().describe("Mô tả, tối đa 2.000 ký tự"),
  san_id: id("san_id").optional().describe("Gắn với sân con này (mã lấy từ tim_san)"),
  ma_don: id("ma_don").optional().describe("Gắn với đơn đặt sân này (không gắn cả sân lẫn đơn)"),
  nguoi_lam_id: id("nguoi_lam_id")
    .optional()
    .describe(
      "Giao cho nhân viên này (mã lấy từ danh_sach_nhan_vien); bỏ trống thì việc ở cột Mới",
    ),
  han_ngay: dateParam("Ngày hạn (đi kèm han_gio)").optional(),
  han_gio: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "han_gio phải dạng HH:mm (giờ Việt Nam)")
    .optional()
    .describe("Giờ hạn HH:mm giờ Việt Nam, mốc 15 phút (đi kèm han_ngay)"),
});

// Tên trường của Kanban → tên tham số của tool (để thông báo lỗi nói đúng thứ AI đã gửi)
const PARAM_OF: Record<string, string> = {
  title: "tieu_de",
  description: "mo_ta",
  courtId: "san_id",
  bookingId: "ma_don",
  assigneeId: "nguoi_lam_id",
  dueAt: "han_ngay, han_gio",
};

const detailsOf = (details: unknown): Array<{ field: string; message: string }> =>
  Array.isArray(details)
    ? details.flatMap((d: unknown) =>
        typeof d === "object" && d !== null && "field" in d && "message" in d
          ? [
              {
                field: PARAM_OF[String(d.field)] ?? String(d.field),
                message: String(d.message),
              },
            ]
          : [],
      )
    : [];

const BAD_REQUEST_MESSAGE = "Dữ liệu không hợp lệ";

export const taoViec = defineTool({
  name: "tao_viec",
  description:
    "Tạo một công việc trên bảng Kanban. Có nguoi_lam_id thì việc vào cột Đã giao, không có thì cột Mới. " +
    "Hạn tuỳ chọn (han_ngay + han_gio giờ Việt Nam, mốc 15 phút, sau bây giờ, tối đa 90 ngày). Có ghi dữ " +
    "liệu: hãy hỏi người dùng xác nhận trước khi gọi; nếu cần chọn người làm, gọi danh_sach_nhan_vien trước. " +
    "Không tạo trùng khi đã tạo rồi. Sửa / xoá / kéo thả việc làm trên web: /admin/tasks",
  audience: "admin",
  effect: "write",
  input,
  run: async (args, ctx) => {
    const userId = assertActor(ctx.actor, "admin");
    if ((args.han_ngay === undefined) !== (args.han_gio === undefined)) {
      throw new ToolError("THAM_SO_SAI", "Hạn cần có cả han_ngay và han_gio");
    }
    const raw: Record<string, unknown> = { title: args.tieu_de };
    if (args.mo_ta !== undefined) raw["description"] = args.mo_ta;
    if (args.san_id !== undefined) raw["courtId"] = args.san_id;
    if (args.ma_don !== undefined) raw["bookingId"] = args.ma_don;
    if (args.nguoi_lam_id !== undefined) raw["assigneeId"] = args.nguoi_lam_id;
    if (args.han_ngay !== undefined && args.han_gio !== undefined) {
      raw["dueAt"] = toInstant(args.han_ngay, args.han_gio).toISOString();
    }

    // Cùng schema với POST /api/admin/tasks: cùng câu thông báo (trường lạ không có: bản trên là strict)
    const parsed = createBodySchema.safeParse(raw);
    if (!parsed.success) {
      throw new ToolError(
        "BAD_REQUEST",
        BAD_REQUEST_MESSAGE,
        undefined,
        parsed.error.issues.map((i) => ({
          field: PARAM_OF[String(i.path[0] ?? "")] ?? i.path.join("."),
          message: i.message,
        })),
      );
    }
    try {
      const task = await createTask(parsed.data, userId);
      return {
        data: { id: task.id, cot: TASK_COLUMN_LABEL[task.status], tieu_de: task.title },
        effects: { links: [{ type: "path", href: "/admin/tasks", label: "Mở bảng công việc" }] },
      };
    } catch (err) {
      // Lỗi 400 phụ thuộc dữ liệu (hạn quá khứ / quá xa): giữ mã và câu của Kanban, kèm tên tham số
      if (err instanceof AppError && err.status === 400) {
        throw new ToolError(err.code, err.message, undefined, detailsOf(err.details));
      }
      throw err;
    }
  },
});
