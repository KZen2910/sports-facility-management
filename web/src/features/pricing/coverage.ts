import {
  END_TIME_PATTERN,
  START_TIME_PATTERN,
  formatRange,
  hhmmToMinutes,
  type Slot,
} from "@/lib/validation/pricing";

// Khoảng chưa có giá (BR-09) để xem trước trong dialog sửa ngày. Bảng giá đã lưu dùng `gaps` do
// API trả sẵn (TL-2); hàm này là bản web của findGaps (api/src/modules/pricing/pricing.calc.ts),
// coverage.test.ts so khớp cùng bộ ca với API.

const byStart = (a: Slot, b: Slot) => a.start - b.start || a.end - b.end;

/** Các khoảng trong [open, close) chưa được khung nào phủ (theo thứ tự giờ). */
export const findGaps = (rules: Slot[], open: number, close: number): Slot[] => {
  const gaps: Slot[] = [];
  let cursor = open;
  for (const rule of [...rules].sort(byStart)) {
    if (cursor >= close) break;
    if (rule.end <= cursor) continue;
    if (rule.start >= close) break;
    if (rule.start > cursor) gaps.push({ start: cursor, end: rule.start });
    cursor = Math.max(cursor, rule.end);
  }
  if (cursor < close) gaps.push({ start: cursor, end: close });
  return gaps;
};

type TimedRow = { startTime?: string; endTime?: string };

/**
 * Xem trước "Chưa có giá: …" từ các dòng đang sửa: bỏ qua dòng giờ chưa hợp lệ (đang báo lỗi riêng),
 * trả danh sách "17:00 – 23:00".
 */
export function previewGaps(
  rows: readonly TimedRow[],
  openTime: string,
  closeTime: string,
): string[] {
  const slots: Slot[] = [];
  for (const row of rows) {
    if (!row.startTime || !row.endTime) continue;
    if (!START_TIME_PATTERN.test(row.startTime) || !END_TIME_PATTERN.test(row.endTime)) continue;
    const slot = { start: hhmmToMinutes(row.startTime), end: hhmmToMinutes(row.endTime) };
    if (slot.end > slot.start) slots.push(slot);
  }
  return findGaps(slots, hhmmToMinutes(openTime), hhmmToMinutes(closeTime)).map((g) =>
    formatRange(g.start, g.end),
  );
}

/** ["10:00 – 12:00", "17:00 – 23:00"] → "Chưa có giá: 10:00 – 12:00, 17:00 – 23:00" (BR-09). */
export const gapWarning = (ranges: readonly string[]): string | null =>
  ranges.length > 0 ? `Chưa có giá: ${ranges.join(", ")}` : null;
