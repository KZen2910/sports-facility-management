import {
  FORM_FIELDS,
  MODE_OPTIONS,
  SCOPE_OPTIONS,
  toFormValues,
  type AdminSeasonalTheme,
} from "./schema";

// Khôi phục mặc định ở cấp trang (thiết kế lại 2026-12): chủ đề nào có cấu hình ĐÃ LƯU khác `defaults`
// thì được liệt kê và lưu lại bằng API lưu hiện có.

/** Cấu hình đã lưu khác mặc định (chế độ, mức độ, hoặc ngày của chủ đề dương lịch). */
export function differsFromDefaults(theme: AdminSeasonalTheme): boolean {
  const saved = toFormValues(theme);
  const defaults = toFormValues(theme.defaults);
  return FORM_FIELDS.some((field) => saved[field] !== defaults[field]);
}

const labelOf = (options: readonly { value: string; label: string }[], value: string): string =>
  options.find((o) => o.value === value)?.label ?? value;

/** "Noel: Luôn bật → Tự động theo lịch; Ngày 01/12–05/02 → 01/12–01/01" */
export function describeRestore(theme: AdminSeasonalTheme): string {
  const saved = toFormValues(theme);
  const defaults = toFormValues(theme.defaults);
  const parts: string[] = [];
  if (saved.mode !== defaults.mode) {
    parts.push(`${labelOf(MODE_OPTIONS, saved.mode)} → ${labelOf(MODE_OPTIONS, defaults.mode)}`);
  }
  if (saved.scope !== defaults.scope) {
    parts.push(
      `${labelOf(SCOPE_OPTIONS, saved.scope)} → ${labelOf(SCOPE_OPTIONS, defaults.scope)}`,
    );
  }
  if (saved.start !== defaults.start || saved.end !== defaults.end) {
    parts.push(`Ngày ${saved.start}–${saved.end} → ${defaults.start}–${defaults.end}`);
  }
  return `${theme.name}: ${parts.join("; ")}`;
}
