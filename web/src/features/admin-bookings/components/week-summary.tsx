import { formatVnd } from "@/lib/format";
import type { AdminCalendar } from "../types";

// Tóm tắt tuần của cụm (design 4.2, AC-05.5, Q16): số đơn chưa huỷ, số đã nhận sân, tổng tiền
// tạm tính (chuỗi Decimal từ API, chỉ định dạng – không cộng ở trình duyệt). Không phải doanh thu.

export const weekSummaryText = (summary: AdminCalendar["summary"]): string =>
  `${summary.total} đơn · Đã nhận sân ${summary.checkedIn} · Tạm tính ${formatVnd(summary.totalAmount)}`;

export function WeekSummary({ summary }: { summary: AdminCalendar["summary"] }) {
  return (
    <p
      className="flex flex-col gap-0.5 text-sm sm:flex-row sm:items-baseline sm:gap-2"
      aria-live="polite"
    >
      <span className="font-medium">{weekSummaryText(summary)}</span>
      <span className="text-xs text-muted-foreground">Chưa phải doanh thu</span>
    </p>
  );
}
