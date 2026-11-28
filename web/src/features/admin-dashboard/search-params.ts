import { isPositiveIntString } from "@/lib/validation/admin-bookings";
import type { DashboardRange } from "./types";

// Tham số URL của /admin (design 4.3, AC-04.2). URL là nguồn trạng thái, đọc MỀM: `venueId` chỉ nhận
// chuỗi chữ số 1..MAX_INT, `range` chỉ "7" / "30"; sai hoặc lặp → bỏ (tất cả cụm, 7 ngày) và báo
// `needsCleanup` để trang xoá tham số sai khỏi URL bằng replaceState, không báo lỗi. `range` mặc
// định 7 không ghi lên URL.

export type RawParams = { getAll: (name: string) => string[] };

export const DASHBOARD_PATH = "/admin";
export const DEFAULT_RANGE: DashboardRange = 7;
export const DASHBOARD_RANGES: readonly DashboardRange[] = [7, 30];

export type DashboardParams = { venueId: number | null; range: DashboardRange };

export type ParsedDashboardParams = DashboardParams & {
  /** URL có tham số sai / lặp / thừa ("range=7") cần xoá. */
  needsCleanup: boolean;
};

export function parseDashboardParams(raw: RawParams): ParsedDashboardParams {
  const venueValues = raw.getAll("venueId");
  const rangeValues = raw.getAll("range");

  const venueOk = venueValues.length === 1 && isPositiveIntString(venueValues[0]);
  const venueId = venueOk ? Number(venueValues[0]) : null;

  const rangeOk = rangeValues.length === 1 && rangeValues[0] === "30";
  const range: DashboardRange = rangeOk ? 30 : DEFAULT_RANGE;

  // Giữ đúng chuỗi người dùng gõ ("007" → 7 vẫn hợp lệ như API) nhưng ghi lại dạng gọn
  const venueClean = venueValues.length === 0 || (venueOk && venueValues[0] === String(venueId));
  const rangeClean = rangeValues.length === 0 || rangeOk;
  return { venueId, range, needsCleanup: !venueClean || !rangeClean };
}

/** Chuỗi query của trang (không "?"); không ghi giá trị mặc định. */
export function dashboardQuery({ venueId, range }: DashboardParams): string {
  const search = new URLSearchParams();
  if (venueId !== null) search.set("venueId", String(venueId));
  if (range !== DEFAULT_RANGE) search.set("range", String(range));
  return search.toString();
}

/** Đường dẫn trang /admin với bộ lọc. */
export function dashboardHref(params: DashboardParams): string {
  const query = dashboardQuery(params);
  return query ? `${DASHBOARD_PATH}?${query}` : DASHBOARD_PATH;
}

/** "Xem tất cả" của khối Sắp diễn ra (TL-10): danh sách đơn hôm nay, giữ cụm đang lọc. */
export function upcomingAllHref(date: string, venueId: number | null): string {
  const search = new URLSearchParams({ from: date, to: date });
  if (venueId !== null) search.set("venueId", String(venueId));
  return `/admin/bookings?${search}`;
}

/** Một đơn sắp diễn ra → bảng chi tiết đơn ở /admin/bookings. */
export const bookingDetailHref = (id: number): string => `/admin/bookings?bookingId=${id}`;

/** Lối tắt "Tạo việc": mở Kanban với hộp tạo việc đã mở (`?new=1`, tasks-board-page đọc rồi xoá khỏi URL). */
export const CREATE_TASK_HREF = "/admin/tasks?new=1";

/** Thẻ việc quá hạn → bảng Kanban lọc sẵn việc quá hạn (TL-10). */
export const OVERDUE_TASKS_HREF = "/admin/tasks?due=overdue";
