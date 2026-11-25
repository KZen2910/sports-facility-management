import { z } from "zod";
import { MAX_INT_ID, collapseText } from "./admin-bookings";

// Kiểm tra dữ liệu của bảng công việc (design tasks 2.2, 10.1 D-1..D-4). CÙNG quy tắc và CÙNG câu
// với api/src/modules/tasks/tasks.schema.ts (+ validateDue của tasks.rules.ts) – test parity
// (tasks.parity.test.ts, TC-156) chạy cùng bộ ca qua hai phía.
//   - Độ dài đếm theo `.length` (emoji = 2, Q-QA-11), bộ đếm "n/2000" của web cũng vậy.
//   - Mã trong BODY là số nguyên JSON thật (D-1): web luôn gửi số, không gửi chuỗi.
//   - "Hạn sau hiện tại" và "≤ 90 ngày" cần đồng hồ: web kiểm bằng `now` (giờ máy chủ ước tính),
//     máy chủ kiểm lại khi lưu (BR-08).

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

/** Câu của 400 phụ thuộc dữ liệu (tasks.errors.ts TASK_MESSAGES) mà web cũng kiểm trước. */
export const DUE_MESSAGES = {
  dueInPast: "Hạn phải sau thời điểm hiện tại",
  dueTooFar: "Hạn không được xa quá 90 ngày",
} as const;

export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const DESCRIPTION_MAX = 2000;
export const DUE_STEP_MINUTES = 15;
export const DUE_MAX_DAYS = 90;
export const DONE_LIMIT_DEFAULT = 20;
export const DONE_LIMIT_STEP = 20;
export const DONE_LIMIT_MAX = 500;
export const OPEN_LIMIT = 500;
const DAY_MS = 24 * 60 * 60_000;
const ID_INVALID = "Mã không hợp lệ";

const M = TASK_SCHEMA_MESSAGES;

const objectError = (issue: { code?: string }) =>
  issue.code === "unrecognized_keys" ? M.unknownField : M.bodyInvalid;

const strictBody = <T extends z.core.$ZodLooseShape>(shape: T) =>
  z.strictObject(shape, { error: objectError });

// Tiêu đề một dòng: ký tự điều khiển (gồm xuống dòng, trừ tab), định dạng (RLO, ZWSP…), Zalgo.
const INVALID_TITLE = /[^\P{C}\t]|\p{M}{4,}/u;
// Mô tả nhiều dòng: giữ \n và \t
const INVALID_DESCRIPTION = /[^\P{C}\n\t]|\p{M}{4,}/u;

/** NFC → độ dài sau khi gộp khoảng trắng → ký tự trên bản NFC (D-3) → bản đã gộp. */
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

/** Mô tả lưu: NFC, \r\n → \n, cắt hai đầu, GIỮ xuống dòng; rỗng → null. */
export const normalizeDescription = (raw: string): string =>
  raw.normalize("NFC").replace(/\r\n/g, "\n").trim();

export const descriptionSchema = z
  .union([z.string(), z.null()], { error: M.descriptionInvalid })
  .transform((raw, ctx) => {
    if (raw === null) return null;
    const text = normalizeDescription(raw);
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

export const versionSchema = z
  .number({ error: M.versionInvalid })
  .int(M.versionInvalid)
  .min(0, M.versionInvalid)
  .max(MAX_INT_ID, M.versionInvalid);

/** Mã trong BODY: số nguyên dương thật (D-1). */
export const bodyId = z
  .number({ error: ID_INVALID })
  .int(ID_INVALID)
  .positive(ID_INVALID)
  .max(MAX_INT_ID, ID_INVALID);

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

/** Body POST /api/admin/tasks. */
export const createBodySchema = strictBody({ title: titleSchema, ...contentShape }).refine(
  oneAttachment,
  { path: ["bookingId"], message: M.oneAttachment },
);

/** Body PATCH /api/admin/tasks/:id – version + ít nhất một trường đã đổi. */
export const updateBodySchema = strictBody({
  version: versionSchema,
  title: titleSchema.optional(),
  ...contentShape,
})
  .refine(oneAttachment, { path: ["bookingId"], message: M.oneAttachment })
  .refine((v) => Object.keys(v).some((k) => k !== "version"), {
    message: M.noChanges,
    when: (payload) => payload.issues.length === 0,
  });

const TASK_STATUS_VALUES = ["NEW", "ASSIGNED", "IN_PROGRESS", "DONE"] as const;

/** Body POST /api/admin/tasks/:id/move. */
export const moveBodySchema = strictBody({
  version: versionSchema,
  status: z.enum(TASK_STATUS_VALUES, { error: M.statusInvalid }),
  afterId: nullableId.default(null),
  assigneeId: nullableId.optional(),
}).refine((v) => !(v.status === "NEW" && v.assigneeId !== undefined), {
  path: ["assigneeId"],
  message: M.newWithAssignee,
});

/** Body POST /api/staff/tasks/:id/transition (không có NEW). */
export const transitionBodySchema = strictBody({
  version: versionSchema,
  status: z.enum(["ASSIGNED", "IN_PROGRESS", "DONE"], { error: M.statusInvalid }),
});

export type CreateTaskBody = z.input<typeof createBodySchema>;
export type UpdateTaskBody = z.input<typeof updateBodySchema>;
export type MoveTaskBody = z.input<typeof moveBodySchema>;
export type TransitionBody = z.input<typeof transitionBodySchema>;

// ----- Hạn (BR-08, design 2.9) -----

/**
 * Như validateDue của API: trùng hạn đang lưu → hợp lệ (không kiểm lại); ≤ now → quá khứ;
 * > now + 90 ngày → quá xa. Trả câu lỗi hoặc null.
 */
export function dueError(due: Date, now: number, previous?: string | null): string | null {
  if (previous && Date.parse(previous) === due.getTime()) return null;
  if (due.getTime() <= now) return DUE_MESSAGES.dueInPast;
  if (due.getTime() > now + DUE_MAX_DAYS * DAY_MS) return DUE_MESSAGES.dueTooFar;
  return null;
}

/** Ngày "yyyy-MM-dd" + giờ "HH:mm" theo giờ Việt Nam → ISO có múi giờ (+07:00). */
export const vnDueIso = (date: string, time: string): string => `${date}T${time}:00+07:00`;

// ----- Form của sheet tạo / sửa (design 4.1) -----

export const ATTACH_KINDS = ["none", "court", "booking"] as const;
export type AttachKind = (typeof ATTACH_KINDS)[number];

export const FORM_MESSAGES = {
  courtRequired: "Chọn sân",
  venueRequired: "Chọn cụm sân",
  bookingRequired: "Nhập mã đơn",
  bookingInvalid: "Mã đơn không hợp lệ",
  timeRequired: "Chọn giờ",
} as const;

/** Giá trị của form (mọi ô là chuỗi; "" = chưa chọn). */
export type TaskFormValues = {
  title: string;
  description: string;
  attach: AttachKind;
  venueId: string;
  courtId: string;
  bookingId: string;
  /** "yyyy-MM-dd" ngày VN, "" = không hạn. */
  dueDate: string;
  /** "HH:mm" giờ VN. */
  dueTime: string;
  /** "" = Chưa giao. */
  assigneeId: string;
};

const DIGITS = /^\d+$/;
const toId = (s: string): number | null =>
  DIGITS.test(s) && Number(s) >= 1 && Number(s) <= MAX_INT_ID ? Number(s) : null;

/** Nội dung đã chuẩn hoá từ form – cùng dạng các trường của body. */
export type TaskContent = {
  title: string;
  description: string | null;
  courtId: number | null;
  bookingId: number | null;
  dueAt: string | null;
  assigneeId: number | null;
};

type FormContext = {
  /** Giờ hiện tại (ms) theo máy chủ để kiểm hạn. */
  now: number;
  /** Hạn đang lưu khi sửa (ISO); giữ nguyên → không kiểm lại (BR-08). */
  previousDue?: string | null;
};

/**
 * Schema của form. Lỗi gắn vào đúng ô (`title`, `description`, `courtId`, `bookingId`, `dueDate`,
 * `dueTime`); kết quả là nội dung đã chuẩn hoá (dueAt dạng ISO UTC).
 */
export const taskFormSchema = ({ now, previousDue = null }: FormContext) =>
  z
    .object({
      title: z.string(),
      description: z.string(),
      attach: z.enum(ATTACH_KINDS),
      venueId: z.string(),
      courtId: z.string(),
      bookingId: z.string(),
      dueDate: z.string(),
      dueTime: z.string(),
      assigneeId: z.string(),
    })
    .transform((v, ctx): TaskContent => {
      const issue = (path: keyof TaskFormValues, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });

      const title = titleSchema.safeParse(v.title);
      if (!title.success) issue("title", title.error.issues[0].message);
      const description = descriptionSchema.safeParse(v.description);
      if (!description.success) issue("description", description.error.issues[0].message);

      let courtId: number | null = null;
      let bookingId: number | null = null;
      if (v.attach === "court") {
        courtId = toId(v.courtId);
        if (courtId === null) {
          if (v.venueId === "") issue("venueId", FORM_MESSAGES.venueRequired);
          issue("courtId", FORM_MESSAGES.courtRequired);
        }
      } else if (v.attach === "booking") {
        const raw = v.bookingId.trim().replace(/^#/, "");
        bookingId = toId(raw);
        if (bookingId === null) {
          issue(
            "bookingId",
            raw === "" ? FORM_MESSAGES.bookingRequired : FORM_MESSAGES.bookingInvalid,
          );
        }
      }

      let dueAt: string | null = null;
      // Ngày trống = không hạn (giờ bị bỏ qua); có ngày thì bắt buộc giờ
      if (v.dueDate !== "") {
        if (v.dueTime === "") issue("dueTime", FORM_MESSAGES.timeRequired);
        else {
          const parsed = dueAtSchema.safeParse(vnDueIso(v.dueDate, v.dueTime));
          if (!parsed.success) issue("dueDate", parsed.error.issues[0].message);
          else {
            const error = dueError(parsed.data, now, previousDue);
            if (error) issue("dueDate", error);
            else dueAt = parsed.data.toISOString();
          }
        }
      }

      const assigneeId = v.assigneeId === "" ? null : toId(v.assigneeId);
      if (!title.success || !description.success) return z.NEVER;
      return {
        title: title.data,
        description: description.data,
        courtId,
        bookingId,
        dueAt,
        assigneeId,
      };
    });

/** Body tạo việc: chỉ gửi trường có giá trị (vắng = không có). */
export function toCreateBody(content: TaskContent): CreateTaskBody {
  const body: CreateTaskBody = { title: content.title };
  if (content.description !== null) body.description = content.description;
  if (content.courtId !== null) body.courtId = content.courtId;
  if (content.bookingId !== null) body.bookingId = content.bookingId;
  if (content.dueAt !== null) body.dueAt = content.dueAt;
  if (content.assigneeId !== null) body.assigneeId = content.assigneeId;
  return body;
}

/**
 * Body sửa việc: `version` + CHỈ các trường khác lúc mở sheet (Q-QA-03). Gắn kèm đổi → gửi cả cặp
 * (trường còn lại `null`). Không có gì đổi → null (không gửi request).
 */
export function toUpdateBody(
  initial: TaskContent,
  next: TaskContent,
  version: number,
): UpdateTaskBody | null {
  const body: UpdateTaskBody = { version };
  if (next.title !== initial.title) body.title = next.title;
  if (next.description !== initial.description) body.description = next.description;
  if (next.courtId !== initial.courtId || next.bookingId !== initial.bookingId) {
    if (next.bookingId !== null) body.bookingId = next.bookingId;
    else body.courtId = next.courtId;
  }
  const sameDue =
    next.dueAt === initial.dueAt ||
    (next.dueAt !== null &&
      initial.dueAt !== null &&
      Date.parse(next.dueAt) === Date.parse(initial.dueAt));
  if (!sameDue) body.dueAt = next.dueAt;
  if (next.assigneeId !== initial.assigneeId) body.assigneeId = next.assigneeId;
  return Object.keys(body).length > 1 ? body : null;
}
