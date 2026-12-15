import { z } from "zod";
import { COMMON_MESSAGES, MAX_INT_ID, positiveIntId } from "../../lib/commonSchemas";
import { EXPENSE_CATEGORIES } from "../../lib/expenseCategory";
import { collapseText } from "../../lib/zodText";
import { vietnamDateString } from "../../utils/time";
import { addMonthsToMonthStart } from "../admin-dashboard/dashboard.periods";

// Dữ liệu vào của chi phí (design admin-analytics 2.2). Web nạp thẳng file này để dùng CÙNG câu báo
// lỗi (test parity). Mọi lỗi → 400 BAD_REQUEST với câu của ô sai (AC-05.4).

export { EXPENSE_CATEGORIES };

export const MAX_EXPENSE_AMOUNT = 10_000_000_000n;
export const MAX_NOTE_CHARS = 200;
export const MIN_EXPENSE_MONTH = "2000-01";

export const EXPENSE_MESSAGES = {
  monthInvalid: "Tháng không hợp lệ",
  venueRequired: "Vui lòng chọn cụm sân",
  categoryRequired: "Vui lòng chọn danh mục",
  amountRequired: "Số tiền phải lớn hơn 0",
  amountInteger: "Số tiền phải là số nguyên (đồng)",
  amountMax: "Số tiền tối đa 10.000.000.000 ₫",
  noteMax: `Ghi chú tối đa ${MAX_NOTE_CHARS} ký tự`,
  noteInvalidChars: "Ghi chú chứa ký tự không hợp lệ",
  noteRequiredForOther: "Vui lòng ghi rõ khoản chi ở ghi chú",
  versionInvalid: "Phiên bản không hợp lệ",
  immutable: "Không đổi được tháng hoặc cụm sân của khoản chi, hãy xoá và thêm lại",
  demo: "Tài khoản demo không được thực hiện thao tác này",
} as const;
const m = EXPENSE_MESSAGES;

// Tháng cho phép: 2000-01 .. tháng hiện tại giờ VN + 1 (Q12). Thuần: `now` truyền vào (test cố định giờ).
export const monthInAllowedRange = (month: string, now: Date): boolean => {
  const current = `${vietnamDateString(now).slice(0, 7)}-01`;
  const max = addMonthsToMonthStart(current, 1).slice(0, 7);
  return month >= MIN_EXPENSE_MONTH && month <= max;
};

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthKey = z.string({ error: m.monthInvalid }).regex(MONTH_PATTERN, m.monthInvalid);

// Như positiveIntId nhưng câu lỗi riêng cho ô "Cụm sân"
const venueIdField = z
  .union(
    [
      z.number(),
      z
        .string()
        .regex(/^\d+$/)
        .transform((s) => Number(s)),
    ],
    { error: m.venueRequired },
  )
  .pipe(z.number().int(m.venueRequired).positive(m.venueRequired).max(MAX_INT_ID, m.venueRequired));

// Số tiền: số nguyên an toàn HOẶC chuỗi chỉ gồm chữ số (web gửi chuỗi để không lệch số lớn) → bigint
// trong 1..10.000.000.000. Thiếu / rỗng / ≤ 0 → "lớn hơn 0"; có phần lẻ hoặc không phải số → "số nguyên".
const amount = z
  .union([z.number(), z.string()], { error: m.amountRequired })
  .transform((v, ctx): bigint => {
    const fail = (message: string): bigint => {
      ctx.issues.push({ code: "custom", message, input: v });
      return 0n;
    };
    let parsed: bigint;
    if (typeof v === "number") {
      if (!Number.isInteger(v)) return fail(m.amountInteger);
      if (!Number.isSafeInteger(v)) return fail(m.amountMax);
      parsed = BigInt(v);
    } else {
      const t = v.trim();
      if (t === "") return fail(m.amountRequired);
      if (!/^-?\d+$/.test(t)) return fail(m.amountInteger);
      parsed = BigInt(t);
    }
    if (parsed <= 0n) return fail(m.amountRequired);
    if (parsed > MAX_EXPENSE_AMOUNT) return fail(m.amountMax);
    return parsed;
  });

// Ký tự điều khiển / định dạng / chưa gán (\p{C}: Cc, Cf như ZWSP, RLO, U+00AD; Cs; Co; Cn) bị từ chối
// như reasonSchema (commonSchemas.ts, review T-4): ghi chú chỉ gồm ký tự vô hình KHÔNG được coi là "có
// ghi chú" (danh mục "Khác" bắt buộc ghi chú). Tab / xuống dòng đã thành dấu cách ở collapseText.
const INVALID_NOTE_CHARS = /\p{C}/u;

// Ghi chú: NFC + gộp khoảng trắng rồi mới kiểm độ dài (dừng ở lỗi đầu) rồi ký tự; "" → null
const note = z
  .string({ error: m.noteMax })
  .transform(collapseText)
  .pipe(
    z
      .string()
      .max(MAX_NOTE_CHARS, { message: m.noteMax, abort: true })
      .refine((s) => !INVALID_NOTE_CHARS.test(s), m.noteInvalidChars),
  )
  .transform((s): string | null => (s === "" ? null : s))
  .nullish()
  .transform((s): string | null => s ?? null);

const category = z.enum(EXPENSE_CATEGORIES, { error: m.categoryRequired });

// "Khác" bắt buộc có ghi chú
const otherNeedsNote = (v: { category: string; note: string | null }, ctx: z.RefinementCtx) => {
  if (v.category === "OTHER" && v.note === null) {
    ctx.addIssue({ code: "custom", path: ["note"], message: m.noteRequiredForOther });
  }
};

const monthInRange = (v: { month: string }, ctx: z.RefinementCtx) => {
  // Sai định dạng đã báo ở ô `month` (regex không dừng superRefine): không báo thêm lần nữa
  if (MONTH_PATTERN.test(v.month) && !monthInAllowedRange(v.month, new Date())) {
    ctx.addIssue({ code: "custom", path: ["month"], message: m.monthInvalid });
  }
};

export const listQuerySchema = z.object({
  month: monthKey.optional(), // thiếu → tháng hiện tại (service)
  venueId: positiveIntId.optional(),
});

export const createBodySchema = z
  .strictObject({ month: monthKey, venueId: venueIdField, category, amount, note })
  .superRefine(otherNeedsNote)
  .superRefine(monthInRange);

// Gửi `month` / `venueId` khi sửa → 400 immutable (TQ-5): trường lạ của strictObject dùng câu này
export const updateBodySchema = z
  .strictObject(
    {
      version: z
        .number({ error: m.versionInvalid })
        .int(m.versionInvalid)
        .min(1, m.versionInvalid)
        .max(MAX_INT_ID, m.versionInvalid),
      category,
      amount,
      note,
    },
    { error: m.immutable },
  )
  .superRefine(otherNeedsNote);

export const deleteQuerySchema = z.object({
  version: z
    .string({ error: m.versionInvalid })
    .regex(/^\d+$/, m.versionInvalid)
    .transform(Number)
    .pipe(
      z.number().int(m.versionInvalid).min(1, m.versionInvalid).max(MAX_INT_ID, m.versionInvalid),
    ),
});

// Body của E5, query của E6
export const noExpenseSchema = z
  .strictObject({ month: monthKey, venueId: venueIdField })
  .superRefine(monthInRange);

export const expenseIdParamSchema = z.object({
  id: z.coerce
    .number({ error: COMMON_MESSAGES.idInvalid })
    .int(COMMON_MESSAGES.idInvalid)
    .positive(COMMON_MESSAGES.idInvalid)
    .max(MAX_INT_ID, COMMON_MESSAGES.idInvalid),
});

export type ListQuery = z.infer<typeof listQuerySchema>;
export type CreateBody = z.infer<typeof createBodySchema>;
export type UpdateBody = z.infer<typeof updateBodySchema>;
export type DeleteQuery = z.infer<typeof deleteQuerySchema>;
export type NoExpenseInput = z.infer<typeof noExpenseSchema>;
