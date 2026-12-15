import { z } from "zod";
import { EXPENSE_CATEGORIES } from "@/lib/expense-category";
import { collapseText } from "@/lib/validation/admin-bookings";

// Kiểm tra form khoản chi phí (design admin-analytics 2.2, 4.4, AC-05.4, BR-14): CÙNG giới hạn và câu lỗi
// với expenses.schema.ts của API (expenses.parity.test.ts nạp file API chạy cùng bộ ca). Số tiền là chuỗi
// chữ số (MoneyField giữ chuỗi, gửi chuỗi để không lệch số lớn); tháng "yyyy-MM".

export const EXPENSE_MESSAGES = {
  monthInvalid: "Tháng không hợp lệ",
  venueRequired: "Vui lòng chọn cụm sân",
  categoryRequired: "Vui lòng chọn danh mục",
  amountRequired: "Số tiền phải lớn hơn 0",
  amountInteger: "Số tiền phải là số nguyên (đồng)",
  amountMax: "Số tiền tối đa 10.000.000.000 ₫",
  noteMax: "Ghi chú tối đa 200 ký tự",
  noteInvalidChars: "Ghi chú chứa ký tự không hợp lệ",
  noteRequiredForOther: "Vui lòng ghi rõ khoản chi ở ghi chú",
  versionInvalid: "Phiên bản không hợp lệ",
  immutable: "Không đổi được tháng hoặc cụm sân của khoản chi, hãy xoá và thêm lại",
  demo: "Tài khoản demo không được thực hiện thao tác này",
} as const;

export const MAX_EXPENSE_AMOUNT = BigInt(10_000_000_000);
export const NOTE_MAX = 200;
export const MIN_EXPENSE_MONTH = "2000-01";

// Như INVALID_NOTE_CHARS của API (review T-4): ký tự điều khiển / định dạng / chưa gán (\p{C}, vd. ZWSP, RLO)
// bị từ chối, nên ghi chú chỉ gồm ký tự vô hình không được coi là "có ghi chú" cho danh mục "Khác".
const INVALID_NOTE_CHARS = /\p{C}/u;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Tháng "yyyy-MM" của một ngày "yyyy-MM-dd" cộng `offset` tháng. */
export function addMonthKey(month: string, offset: number): string {
  const total = Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + offset;
  const year = Math.floor(total / 12);
  return `${String(year).padStart(4, "0")}-${String(total - year * 12 + 1).padStart(2, "0")}`;
}

/** Tháng được phép: từ 01/2000 đến tháng hiện tại (giờ VN) + 1 (Q12). `todayVn` = "yyyy-MM-dd". */
export function maxExpenseMonth(todayVn: string): string {
  return addMonthKey(todayVn.slice(0, 7), 1);
}

export const isMonthKey = (value: string): boolean => MONTH_RE.test(value);

export const monthInAllowedRange = (month: string, todayVn: string): boolean =>
  isMonthKey(month) && month >= MIN_EXPENSE_MONTH && month <= maxExpenseMonth(todayVn);

/** Mọi tháng được phép, mới nhất trước (ô "Tháng"). */
export function allowedMonths(todayVn: string): string[] {
  const result: string[] = [];
  for (let m = maxExpenseMonth(todayVn); m >= MIN_EXPENSE_MONTH; m = addMonthKey(m, -1))
    result.push(m);
  return result;
}

/** Lỗi của ô số tiền; undefined = hợp lệ. `raw` là chuỗi người dùng nhập (chữ số, có thể có dấu "."). */
export function amountError(raw: string): string | undefined {
  const text = raw.trim();
  if (text === "" || /^0+$/.test(text)) return EXPENSE_MESSAGES.amountRequired;
  if (!/^\d+$/.test(text)) return EXPENSE_MESSAGES.amountInteger;
  if (BigInt(text) > MAX_EXPENSE_AMOUNT) return EXPENSE_MESSAGES.amountMax;
  return undefined;
}

/** Form thêm / sửa một khoản (mọi ô là chuỗi). `todayVn` để kiểm phạm vi tháng. */
export function buildExpenseFormSchema(todayVn: string) {
  return z
    .object({
      month: z.string(),
      venueId: z.string().min(1, EXPENSE_MESSAGES.venueRequired),
      category: z
        .string()
        .refine(
          (v) => (EXPENSE_CATEGORIES as readonly string[]).includes(v),
          EXPENSE_MESSAGES.categoryRequired,
        ),
      amount: z.string(),
      note: z.string(),
    })
    .superRefine((value, ctx) => {
      if (!monthInAllowedRange(value.month, todayVn)) {
        ctx.addIssue({ code: "custom", path: ["month"], message: EXPENSE_MESSAGES.monthInvalid });
      }
      const amount = amountError(value.amount);
      if (amount) ctx.addIssue({ code: "custom", path: ["amount"], message: amount });
      const note = collapseText(value.note);
      if (note.length > NOTE_MAX) {
        ctx.addIssue({ code: "custom", path: ["note"], message: EXPENSE_MESSAGES.noteMax });
      } else if (INVALID_NOTE_CHARS.test(note)) {
        ctx.addIssue({
          code: "custom",
          path: ["note"],
          message: EXPENSE_MESSAGES.noteInvalidChars,
        });
      } else if (value.category === "OTHER" && note === "") {
        ctx.addIssue({
          code: "custom",
          path: ["note"],
          message: EXPENSE_MESSAGES.noteRequiredForOther,
        });
      }
    });
}

export type ExpenseFormValues = z.infer<ReturnType<typeof buildExpenseFormSchema>>;
