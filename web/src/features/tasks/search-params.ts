import { isPositiveIntString } from "@/lib/validation/admin-bookings";
import { DONE_LIMIT_DEFAULT } from "@/lib/validation/tasks";

// Tham số URL của /admin/tasks (design 4.1, AC-01.3, BR-10, TL-8). URL là nguồn trạng thái của bộ lọc
// và sheet (`taskId`). Đọc MỀM như API: giá trị sai / lặp → "Tất cả" (bỏ tham số), không báo lỗi.
// `doneLimit` ("Xem thêm" cột Xong) giữ trong state, KHÔNG lên URL.

export type RawParams = { getAll: (name: string) => string[] };

export const DUE_FILTERS = ["overdue", "today", "next7", "none"] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];
export type VenueFilter = number | "none";
export type AssigneeFilter = number | "unassigned" | "inactive";

export type BoardFilters = {
  venueId?: VenueFilter;
  assigneeId?: AssigneeFilter;
  due?: DueFilter;
};

export const TASKS_PATH = "/admin/tasks";

export const DUE_FILTER_LABELS: Readonly<Record<DueFilter, string>> = {
  overdue: "Quá hạn",
  today: "Hôm nay",
  next7: "7 ngày tới",
  none: "Không có hạn",
};

const single = (raw: RawParams, name: string): string | undefined => {
  const values = raw.getAll(name);
  return values.length === 1 ? values[0] : undefined;
};

export function parseBoardFilters(raw: RawParams): BoardFilters {
  const filters: BoardFilters = {};
  const venue = single(raw, "venueId");
  if (venue === "none") filters.venueId = "none";
  else if (venue !== undefined && isPositiveIntString(venue)) filters.venueId = Number(venue);
  const assignee = single(raw, "assigneeId");
  if (assignee === "unassigned" || assignee === "inactive") filters.assigneeId = assignee;
  else if (assignee !== undefined && isPositiveIntString(assignee)) {
    filters.assigneeId = Number(assignee);
  }
  const due = single(raw, "due");
  if (due !== undefined && (DUE_FILTERS as readonly string[]).includes(due)) {
    filters.due = due as DueFilter;
  }
  return filters;
}

/** `?taskId=` hợp lệ (số nguyên dương), hoặc null – giá trị sai bị bỏ. */
export function readTaskId(raw: RawParams): number | null {
  const value = single(raw, "taskId");
  return value !== undefined && isPositiveIntString(value) ? Number(value) : null;
}

function filterSearch(filters: BoardFilters): URLSearchParams {
  const search = new URLSearchParams();
  if (filters.venueId !== undefined) search.set("venueId", String(filters.venueId));
  if (filters.assigneeId !== undefined) search.set("assigneeId", String(filters.assigneeId));
  if (filters.due !== undefined) search.set("due", filters.due);
  return search;
}

/** Chuỗi query cho API (không "?"); `doneLimit` chỉ gửi khi khác mặc định. */
export function boardApiQuery(filters: BoardFilters, doneLimit = DONE_LIMIT_DEFAULT): string {
  const search = filterSearch(filters);
  if (doneLimit !== DONE_LIMIT_DEFAULT) search.set("doneLimit", String(doneLimit));
  return search.toString();
}

/** Đường dẫn trang: bộ lọc + `taskId` (nếu có) ở cuối. */
export function boardHref(filters: BoardFilters, taskId: number | null = null): string {
  const search = filterSearch(filters);
  if (taskId !== null) search.set("taskId", String(taskId));
  const query = search.toString();
  return query ? `${TASKS_PATH}?${query}` : TASKS_PATH;
}

export const activeFilterCount = (filters: BoardFilters): number =>
  [filters.venueId, filters.assigneeId, filters.due].filter((v) => v !== undefined).length;

export const hasFilters = (filters: BoardFilters): boolean => activeFilterCount(filters) > 0;

// Giá trị của ô Select (chuỗi; "all" = Tất cả)
export const ALL = "all";
export const filterValue = (value: number | string | undefined): string =>
  value === undefined ? ALL : String(value);

export function withFilter(
  filters: BoardFilters,
  key: keyof BoardFilters,
  value: string,
): BoardFilters {
  const next: BoardFilters = { ...filters };
  delete next[key];
  if (value === ALL) return next;
  // Đọc lại qua parse để chỉ nhận giá trị hợp lệ
  const parsed = parseBoardFilters({ getAll: (name) => (name === key ? [value] : []) });
  return { ...next, ...parsed };
}

// --- Lọc nhanh (design wave5 3.2) ---------------------------------------------------------------
// Lối tắt cho bộ lọc đang có: bấm để bật, bấm lại để bỏ. Mỗi lối tắt chỉ đụng một khoá của bộ lọc.

export const QUICK_FILTERS = [
  { id: "overdue", label: "Quá hạn", key: "due", value: "overdue" },
  { id: "today", label: "Hết hạn hôm nay", key: "due", value: "today" },
  { id: "unassigned", label: "Chưa giao", key: "assigneeId", value: "unassigned" },
] as const;

export type QuickFilterId = (typeof QUICK_FILTERS)[number]["id"];

const quickFilter = (id: QuickFilterId) => QUICK_FILTERS.find((f) => f.id === id)!;

export function isQuickFilterOn(filters: BoardFilters, id: QuickFilterId): boolean {
  const { key, value } = quickFilter(id);
  return filters[key] === value;
}

/** Bật lối tắt (thay giá trị cũ của cùng khoá) hoặc bỏ nó nếu đang bật; giữ các bộ lọc khác. */
export function toggleQuickFilter(filters: BoardFilters, id: QuickFilterId): BoardFilters {
  const { key, value } = quickFilter(id);
  const next: BoardFilters = { ...filters };
  if (filters[key] === value) delete next[key];
  else Object.assign(next, { [key]: value });
  return next;
}
