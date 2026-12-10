import { z } from "zod";
import { courtNotFound } from "../../../lib/errors";
import { MAX_INT_ID } from "../../../lib/commonSchemas";
import { prisma } from "../../../lib/prisma";
import { listAssignees } from "../../tasks/tasks.service";
import { assertActor, capRows } from "./mcp-format";
import { cumParam, venueIdOfSlug } from "./mcp-venues";
import { fold } from "./shared";
import { ToolError, defineTool } from "./tool";

// danh_sach_nhan_vien (design mcp-server 5.2, US-05): nhân viên ĐANG HOẠT ĐỘNG hợp lệ để giao việc (đúng
// listAssignees của Kanban, tasks BR-03). Chỉ trả id + tên (không SĐT / email). Tên trùng → trả hết để
// người dùng chọn, không bao giờ tự chọn.

const COURT_MSG = "san_id phải là số nguyên dương lấy từ tim_san";
const NAME_MSG = "ten phải từ 2 đến 50 ký tự";

const input = z.strictObject({
  cum: cumParam.optional(),
  san_id: z
    .number()
    .int(COURT_MSG)
    .min(1, COURT_MSG)
    .max(MAX_INT_ID, COURT_MSG)
    .optional()
    .describe("Chỉ lấy nhân viên làm ở cụm của sân này"),
  ten: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length >= 2 && v.length <= 50, NAME_MSG)
    .optional()
    .describe("Tên cần tìm (2–50 ký tự, không phân biệt dấu)"),
});

export const danhSachNhanVien = defineTool({
  name: "danh_sach_nhan_vien",
  description:
    "Danh sách nhân viên đang hoạt động có thể giao việc (mã và tên), lọc theo cụm, theo sân (nhân viên làm " +
    "ở cụm của sân đó) hoặc theo tên. Nhiều người trùng tên: hãy hỏi người dùng chọn, không tự chọn.",
  audience: "admin",
  effect: "read",
  input,
  run: async (args, ctx) => {
    assertActor(ctx.actor, "admin");
    let venueId = args.cum === undefined ? undefined : await venueIdOfSlug(args.cum);
    if (args.san_id !== undefined) {
      const court = await prisma.court.findUnique({
        where: { id: args.san_id },
        select: { venueId: true },
      });
      if (!court) throw courtNotFound();
      if (venueId !== undefined && venueId !== court.venueId) {
        throw new ToolError("THAM_SO_SAI", "san_id không thuộc cụm đã chọn");
      }
      venueId = court.venueId;
    }
    const all = await listAssignees({ venueId });
    const key = args.ten === undefined ? null : fold(args.ten);
    const matched = all.filter((p) => key === null || fold(p.name).includes(key));

    let note: string | undefined;
    if (key !== null && matched.length > 1) {
      const sameName = new Set(matched.map((p) => fold(p.name))).size === 1;
      note = sameName
        ? `Có ${matched.length} người trùng tên, hãy hỏi người dùng chọn`
        : `Có ${matched.length} người khớp tên, hãy hỏi người dùng chọn`;
    } else if (key === null) {
      // Không lọc theo tên nhưng có hai người cùng tên: vẫn nhắc để người dùng phân biệt bằng mã
      const names = matched.map((p) => fold(p.name));
      const dup = names.find((n, i) => names.indexOf(n) !== i);
      if (dup !== undefined) {
        const n = names.filter((x) => x === dup).length;
        note = `Có ${n} người trùng tên, hãy hỏi người dùng chọn`;
      }
    }

    const { rows, extra } = capRows(matched.map((p) => ({ id: p.id, ten: p.name })));
    const notes = [note, extra.ghi_chu].filter((n): n is string => n !== undefined);
    return {
      data: {
        nhan_vien: rows,
        ...(extra.con_lai === undefined ? {} : { con_lai: extra.con_lai }),
        ...(notes.length === 0 ? {} : { ghi_chu: notes.join("; ") }),
      },
    };
  },
});
