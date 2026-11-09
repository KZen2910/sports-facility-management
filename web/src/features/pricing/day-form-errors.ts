import type { UseFormSetError } from "react-hook-form";
import { toFormError } from "@/lib/form-errors";
import type { DayRulesFormValues } from "@/lib/validation/pricing";
import { PRICING_ERROR_MESSAGES } from "./errors";

// Lỗi máy chủ của dialog sửa ngày (design 4): 400 / 422 có `details` theo ô `rules.i.field` → lỗi
// dưới đúng ô; còn lại → thông báo chung trên dialog.

const RULE_FIELDS = ["startTime", "endTime", "pricePerHour"] as const;

export type RuleFieldPath = `rules.${number}.${(typeof RULE_FIELDS)[number]}`;

/** Tên mọi ô của `rowCount` dòng: rules.0.startTime, rules.0.endTime, ... */
export const ruleFieldPaths = (rowCount: number): RuleFieldPath[] =>
  Array.from({ length: rowCount }, (_, i) =>
    RULE_FIELDS.map((field): RuleFieldPath => `rules.${i}.${field}`),
  ).flat();

/** Gắn lỗi máy chủ vào ô của form; trả câu cho thông báo chung (null khi mọi lỗi đã vào ô). */
export function applyServerErrors(
  error: unknown,
  rowCount: number,
  setError: UseFormSetError<DayRulesFormValues>,
): string | null {
  const result = toFormError(error, {
    fields: ruleFieldPaths(rowCount),
    messages: PRICING_ERROR_MESSAGES,
  });
  result.fieldErrors.forEach(({ field, message }) => setError(field, { message }));
  return result.banner;
}
