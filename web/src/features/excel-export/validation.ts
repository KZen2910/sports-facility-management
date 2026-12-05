import { z } from "zod";
import { ADMIN_BOOKINGS_MESSAGES, isAdminDate, rangeDays } from "@/lib/validation/admin-bookings";
import { MAX_EXPORT_DAYS } from "./constants";
import { EXPORT_PERIOD_KEYS } from "./periods";

// Kiểm khoảng ngày của hộp xuất (design excel-export 2.3, 4.2, AC-02.4): CÙNG giới hạn và câu lỗi
// với exportQuerySchema của API (validation.test.ts (TC-L29) nạp schema API chạy cùng bộ ca).

export const EXPORT_FORM_MESSAGES = {
  dateRequired: "Chọn khoảng ngày cần xuất",
  dateInvalid: ADMIN_BOOKINGS_MESSAGES.dateInvalid,
  toBeforeFrom: ADMIN_BOOKINGS_MESSAGES.toBeforeFrom,
  rangeTooLong: `Chỉ xuất tối đa ${MAX_EXPORT_DAYS} ngày một lần`,
} as const;

export type RangeErrors = { from?: string; to?: string };

const dateError = (value: string): string | undefined => {
  if (value === "") return EXPORT_FORM_MESSAGES.dateRequired;
  return isAdminDate(value) ? undefined : EXPORT_FORM_MESSAGES.dateInvalid;
};

/** Lỗi theo ô của khoảng ngày "Tuỳ chọn"; rỗng = hợp lệ. */
export function validateExportRange(from: string, to: string): RangeErrors {
  const errors: RangeErrors = {};
  const fromError = dateError(from);
  const toError = dateError(to);
  if (fromError) errors.from = fromError;
  if (toError) errors.to = toError;
  // Kiểm chéo chạy khi cả hai ô có chữ, kể cả khi một ô sai định dạng: đúng như API (refineBookingFilters)
  // nên cùng bộ ca cho cùng câu (parity). Ngày không đọc được thì rangeDays = NaN → không báo "quá dài".
  if (from !== "" && to !== "" && errors.to === undefined) {
    if (to < from) errors.to = EXPORT_FORM_MESSAGES.toBeforeFrom;
    else if (rangeDays(from, to) > MAX_EXPORT_DAYS) errors.to = EXPORT_FORM_MESSAGES.rangeTooLong;
  }
  return errors;
}

// Mọi ô là chuỗi; khoảng ngày chỉ kiểm khi chọn "Tuỳ chọn" (kỳ khác tự tính, luôn hợp lệ).
export const exportFormSchema = z
  .object({
    period: z.enum(EXPORT_PERIOD_KEYS),
    from: z.string(),
    to: z.string(),
    venueId: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.period !== "custom") return;
    const errors = validateExportRange(value.from, value.to);
    if (errors.from) ctx.addIssue({ code: "custom", path: ["from"], message: errors.from });
    if (errors.to) ctx.addIssue({ code: "custom", path: ["to"], message: errors.to });
  });

export type ExportFormValues = z.input<typeof exportFormSchema>;
