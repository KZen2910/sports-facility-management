import { addDays, vnDateOf } from "@/features/browse/dates";

// Kỳ của hộp "Xuất báo cáo Excel" ở /admin (design excel-export 4.2, [Q1]) đổi thành from–to theo
// lịch Việt Nam. CÙNG định nghĩa với trang tổng quan (api/.../dashboard.periods.ts: revenuePeriods,
// occupancyRange) – periods.test.ts so lại từng ngày biên. Không đọc đồng hồ ngầm: "hôm nay" truyền vào.

export const EXPORT_PERIOD_KEYS = ["month", "prevMonth", "last7", "last30", "custom"] as const;
export type ExportPeriodKey = (typeof EXPORT_PERIOD_KEYS)[number];
export const DEFAULT_PERIOD: ExportPeriodKey = "month";

export const PERIOD_LABELS: Record<ExportPeriodKey, string> = {
  month: "Tháng này",
  prevMonth: "Tháng trước",
  last7: "7 ngày gần nhất",
  last30: "30 ngày gần nhất",
  custom: "Tuỳ chọn",
};

export const isPeriodKey = (value: string): value is ExportPeriodKey =>
  (EXPORT_PERIOD_KEYS as readonly string[]).includes(value);

const pad = (n: number) => String(n).padStart(2, "0");

/** Ngày đầu của tháng cách tháng chứa `date` n tháng ("2026-01-15", -1 → "2025-12-01"). */
function monthStart(date: string, offset: number): string {
  const total = Number(date.slice(0, 4)) * 12 + (Number(date.slice(5, 7)) - 1) + offset;
  const year = Math.floor(total / 12);
  return `${String(year).padStart(4, "0")}-${pad(total - year * 12 + 1)}-01`;
}

/** Ngày cuối của tháng bắt đầu bằng `start` (đúng năm nhuận). */
const monthEnd = (start: string): string => addDays(monthStart(start, 1), -1);

export type ExportRange = { from: string; to: string };

/** "Tuỳ chọn" không có khoảng cố định: nơi gọi dùng hai ô ngày. */
export function exportPeriod(
  key: Exclude<ExportPeriodKey, "custom">,
  todayVn: string,
): ExportRange {
  switch (key) {
    case "month": {
      const from = monthStart(todayVn, 0);
      return { from, to: monthEnd(from) };
    }
    case "prevMonth": {
      const from = monthStart(todayVn, -1);
      return { from, to: monthEnd(from) };
    }
    case "last7":
      return { from: addDays(todayVn, -6), to: todayVn };
    case "last30":
      return { from: addDays(todayVn, -29), to: todayVn };
  }
}

/** Ngày hôm nay theo giờ VN: ưu tiên giờ máy chủ (meta.serverTime), không có thì đồng hồ máy. */
export function todayVnFrom(serverTime: string | undefined, now: Date = new Date()): string {
  if (serverTime) {
    const parsed = new Date(serverTime);
    if (!Number.isNaN(parsed.getTime())) return vnDateOf(parsed);
  }
  return vnDateOf(now);
}
