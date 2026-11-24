import { z } from "zod";
import { TaskStatus } from "../../generated/prisma/enums";
import { COMMON_MESSAGES, MAX_INT_ID, positiveIntId } from "../../lib/commonSchemas";
import { collapseText } from "../../lib/zodText";

// Dữ liệu gửi lên của /api/admin/tasks và /api/staff/tasks (design tasks 2.2).
// BODY: z.strictObject – trường lạ (status ở PATCH, createdById, position, completedAt…) → 400
// "Dữ liệu có trường không được phép" (BR-01). QUERY của bảng: z.object + .catch() – giá trị lọc sai
// bị BỎ QUA, không 400 (BR-10, TL-8). Web chép cùng quy tắc (web/src/lib/validation/tasks.ts).
// Độ dài đếm theo `.length` (đơn vị UTF-16, emoji = 2 – Q-QA-11), KHÔNG dùng .min/.max của Zod 4
// (đếm theo ký tự Unicode).

export const TASK_SCHEMA_MESSAGES = {
  unknownField: "Dữ liệu có trường không được phép",
  bodyInvalid: "Dữ liệu gửi lên phải là JSON",
  titleLength: "Tiêu đề từ 3 đến 120 ký tự",
  titleInvalid: "Tiêu đề chứa ký tự không hợp lệ",
  descriptionLength: "Mô tả tối đa 2.000 ký tự",
  descriptionInvalid: "Mô tả chứa ký tự không hợp lệ",
  dueInvalid: "Hạn không hợp lệ",
  dueStep: "Hạn theo bước 15 phút",
  versionInvalid: "Phiên bản không hợp lệ",
  statusInvalid: "Trạng thái không hợp lệ",
  oneAttachment: "Chỉ gắn một sân hoặc một đơn",
  noChanges: "Không có thay đổi",
  newWithAssignee: "Việc ở Mới không có người làm",
} as const;

export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const DESCRIPTION_MAX = 2000;
export const DUE_STEP_MINUTES = 15;
export const DONE_LIMIT_DEFAULT = 20;
export const DONE_LIMIT_STEP = 20;
export const DONE_LIMIT_MAX = 500;

const M = TASK_SCHEMA_MESSAGES;

// Lỗi của chính object body: trường lạ → câu "không được phép", không phải object → câu JSON
const objectError = (issue: { code?: string }) =>
  issue.code === "unrecognized_keys" ? M.unknownField : M.bodyInvalid;

const strictBody = <T extends z.core.$ZodLooseShape>(shape: T) =>
  z.strictObject(shape, { error: objectError });

// Tiêu đề MỘT dòng: ký tự điều khiển (gồm xuống dòng, trừ tab – tab được gộp thành dấu cách),
// định dạng (RLO, ZWSP…), Zalgo (≥ 4 dấu kết hợp liên tiếp) → không hợp lệ.
const INVALID_TITLE = /[^\P{C}\t]|\p{M}{4,}/u;
// Mô tả nhiều dòng: giữ \n và \t
const INVALID_DESCRIPTION = /[^\P{C}\n\t]|\p{M}{4,}/u;

// NFC → kiểm độ dài sau khi gộp khoảng trắng → kiểm ký tự trên bản NFC (trước khi gộp, để xuống
// dòng không bị "giấu" thành dấu cách) → lưu bản đã gộp.
export const titleSchema = z.string({ error: M.titleLength }).transform((raw, ctx) => {
  const nfc = raw.normalize("NFC");
  const text = collapseText(nfc);
  if (text.length < TITLE_MIN || text.length > TITLE_MAX) {
    ctx.addIssue({ code: "custom", message: M.titleLength });
    return z.NEVER;
  }
  if (INVALID_TITLE.test(nfc)) {
    ctx.addIssue({ code: "custom", message: M.titleInvalid });
    return z.NEVER;
  }
  return text;
});

// null / rỗng / toàn khoảng trắng → null; NFC, \r\n → \n, cắt hai đầu, GIỮ xuống dòng
export const descriptionSchema = z
  .union([z.string(), z.null()], { error: M.descriptionInvalid })
  .transform((raw, ctx) => {
    if (raw === null) return null;
    const text = raw.normalize("NFC").replace(/\r\n/g, "\n").trim();
    if (text === "") return null;
    if (text.length > DESCRIPTION_MAX) {
      ctx.addIssue({ code: "custom", message: M.descriptionLength });
      return z.NEVER;
    }
    if (INVALID_DESCRIPTION.test(text)) {
      ctx.addIssue({ code: "custom", message: M.descriptionInvalid });
      return z.NEVER;
    }
    return text;
  });

// ISO 8601 BẮT BUỘC có múi giờ (Z hoặc ±hh:mm); phút chia hết 15, giây = mili giây = 0. "Sau hiện
// tại" và "≤ 90 ngày" kiểm ở service (cần đồng hồ – validateDue).
export const dueAtSchema = z.iso
  .datetime({ offset: true, error: M.dueInvalid })
  .transform((s) => new Date(s))
  .refine(
    (d) =>
      d.getUTCSeconds() === 0 &&
      d.getUTCMilliseconds() === 0 &&
      d.getUTCMinutes() % DUE_STEP_MINUTES === 0,
    M.dueStep,
  );

// Số nguyên thật (không nhận chuỗi "3")
export const versionSchema = z
  .number({ error: M.versionInvalid })
  .int(M.versionInvalid)
  .min(0, M.versionInvalid)
  .max(MAX_INT_ID, M.versionInvalid);

// Mã trong BODY: chỉ số nguyên dương thật – chuỗi "1", true, 1.5, 0, > INT → 400 (TC-027, TC-058).
// Khác positiveIntId (nhận cả chuỗi chữ số, dùng cho params / query).
export const bodyId = z
  .number({ error: COMMON_MESSAGES.idInvalid })
  .int(COMMON_MESSAGES.idInvalid)
  .positive(COMMON_MESSAGES.idInvalid)
  .max(MAX_INT_ID, COMMON_MESSAGES.idInvalid);

const nullableId = bodyId.nullable();

const contentShape = {
  description: descriptionSchema.optional(),
  courtId: nullableId.optional(),
  bookingId: nullableId.optional(),
  dueAt: dueAtSchema.nullable().optional(),
  assigneeId: nullableId.optional(),
};

const oneAttachment = (v: { courtId?: number | null; bookingId?: number | null }) =>
  !(v.courtId != null && v.bookingId != null);

// ----- Params / query -----

export const idParamSchema = z.object({ id: positiveIntId });

const VENUE_NONE = "none";
const ASSIGNEE_FILTERS = ["unassigned", "inactive"] as const;
export const DUE_FILTERS = ["overdue", "today", "next7", "none"] as const;

// doneLimit: chuỗi chữ số, bội của 20, 20..500; vắng / sai → 20 (Q13, TL-9)
const doneLimitSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(DONE_LIMIT_STEP)
      .max(DONE_LIMIT_MAX)
      .refine((n) => n % DONE_LIMIT_STEP === 0),
  )
  .catch(DONE_LIMIT_DEFAULT);

// GET /api/admin/tasks – mọi tham số sai → bỏ qua (undefined = "Tất cả")
export const boardQuerySchema = z.object({
  venueId: z
    .union([z.literal(VENUE_NONE), positiveIntId])
    .optional()
    .catch(undefined),
  assigneeId: z
    .union([z.enum(ASSIGNEE_FILTERS), positiveIntId])
    .optional()
    .catch(undefined),
  due: z.enum(DUE_FILTERS).optional().catch(undefined),
  doneLimit: doneLimitSchema,
});

// GET /api/admin/tasks/assignees – venueId sai → 400 (Q-QA-12)
export const assigneeQuerySchema = z.object({ venueId: positiveIntId.optional() });

// ----- Body -----

// POST /api/admin/tasks
export const createBodySchema = strictBody({ title: titleSchema, ...contentShape }).refine(
  oneAttachment,
  { path: ["bookingId"], message: M.oneAttachment },
);

// PATCH /api/admin/tasks/:id – version + ít nhất một trường nội dung
export const updateBodySchema = strictBody({
  version: versionSchema,
  title: titleSchema.optional(),
  ...contentShape,
})
  .refine(oneAttachment, { path: ["bookingId"], message: M.oneAttachment })
  // Chỉ báo "Không có thay đổi" khi body không có lỗi nào khác (trường lạ, kiểu sai)
  .refine((v) => Object.keys(v).some((k) => k !== "version"), {
    message: M.noChanges,
    when: (payload) => payload.issues.length === 0,
  });

const statusSchema = z.enum(TaskStatus, { error: M.statusInvalid });

// POST /api/admin/tasks/:id/move
export const moveBodySchema = strictBody({
  version: versionSchema,
  status: statusSchema,
  afterId: nullableId.default(null),
  assigneeId: nullableId.optional(),
}).refine((v) => !(v.status === TaskStatus.NEW && v.assigneeId !== undefined), {
  path: ["assigneeId"],
  message: M.newWithAssignee,
});

// DELETE /api/admin/tasks/:id?version= – chuỗi chữ số; mảng (tham số lặp) / rỗng → 400
export const deleteQuerySchema = z.object({
  version: z
    .string({ error: M.versionInvalid })
    .regex(/^\d+$/, M.versionInvalid)
    .transform(Number)
    .pipe(versionSchema),
});

// POST /api/staff/tasks/:id/transition – không có NEW (AC-05.3)
export const STAFF_TARGETS = [
  TaskStatus.ASSIGNED,
  TaskStatus.IN_PROGRESS,
  TaskStatus.DONE,
] as const;
export const transitionBodySchema = strictBody({
  version: versionSchema,
  status: z.enum(STAFF_TARGETS, { error: M.statusInvalid }),
});

export type IdParam = z.infer<typeof idParamSchema>;
export type BoardQuery = z.infer<typeof boardQuerySchema>;
export type AssigneeQuery = z.infer<typeof assigneeQuerySchema>;
export type CreateBody = z.infer<typeof createBodySchema>;
export type UpdateBody = z.infer<typeof updateBodySchema>;
export type MoveBody = z.infer<typeof moveBodySchema>;
export type DeleteQuery = z.infer<typeof deleteQuerySchema>;
export type TransitionBody = z.infer<typeof transitionBodySchema>;
