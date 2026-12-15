import { ADMIN_BOOKINGS_MESSAGES, isAdminDate } from "@/lib/validation/admin-bookings";
import { MAX_ANALYTICS_DAYS, MAX_DAY_GROUP_DAYS, daysBetween } from "./periods";

// Kiểm khoảng ngày "Tuỳ chọn" của thanh công cụ (AC-01.5): CÙNG giới hạn và câu lỗi với
// ANALYTICS_MESSAGES của API (analytics.schema.ts); validation.parity.test.ts so lại câu.

export const ANALYTICS_MESSAGES = {
  dateInvalid: ADMIN_BOOKINGS_MESSAGES.dateInvalid,
  toBeforeFrom: "Ngày kết thúc phải từ ngày bắt đầu trở đi",
  rangeTooLong: `Chỉ xem tối đa ${MAX_ANALYTICS_DAYS} ngày một lần`,
  dayTooLong: `Khoảng dài hơn ${MAX_DAY_GROUP_DAYS} ngày, hãy xem theo tuần hoặc tháng`,
  groupInvalid: "Cách xem không hợp lệ",
} as const;

export type RangeErrors = { from?: string; to?: string };

/** Lỗi theo ô của khoảng ngày; rỗng = hợp lệ. Ngày trống không báo (người dùng đang gõ). */
export function validateAnalyticsRange(from: string, to: string): RangeErrors {
  const errors: RangeErrors = {};
  if (from !== "" && !isAdminDate(from)) errors.from = ANALYTICS_MESSAGES.dateInvalid;
  if (to !== "" && !isAdminDate(to)) errors.to = ANALYTICS_MESSAGES.dateInvalid;
  // Như refineRange của API: kiểm thứ tự / độ dài cả khi ô "Từ" sai định dạng (API báo cả hai lỗi,
  // mỗi ô giữ câu đầu tiên), nên ô "Đến" sai định dạng vẫn giữ "Ngày không hợp lệ".
  if (from !== "" && to !== "" && !errors.to) {
    if (to < from) errors.to = ANALYTICS_MESSAGES.toBeforeFrom;
    else if (daysBetween(from, to) > MAX_ANALYTICS_DAYS)
      errors.to = ANALYTICS_MESSAGES.rangeTooLong;
  }
  return errors;
}
