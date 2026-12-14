import { isAdminDate, isPositiveIntString } from "@/lib/validation/admin-bookings";
import {
  DEFAULT_PERIOD_KEY,
  MAX_ANALYTICS_DAYS,
  MAX_DAY_GROUP_DAYS,
  autoGroup,
  daysBetween,
  quickPeriod,
} from "./periods";
import { ANALYTICS_GROUPS, type AnalyticsGroup, type AnalyticsParams } from "./types";

// Tham số URL của /admin/analytics (design 4.3, AC-01.1, AC-01.5). URL là nguồn trạng thái, đọc MỀM:
//   - `from` / `to` phải đúng dạng, trong 2000–2099, to ≥ from, ≤ 366 ngày; sai thì bỏ CẢ HAI, dùng
//     30 ngày gần nhất;
//   - `group` sai hoặc không được phép ("day" cho khoảng > 92 ngày) → autoGroup;
//   - `venueId` / `sportId` là chuỗi chữ số 1..MAX_INT; `compare` chỉ nhận "0".
// Mặc định VẪN được ghi lên URL (AC-01.1). `needsCleanup` = URL khác dạng chuẩn → trang replaceState.

export type RawParams = { getAll: (name: string) => string[] };

export const ANALYTICS_PATH = "/admin/analytics";
export const EXPENSES_PATH = "/admin/analytics/expenses";

export type ParsedAnalyticsParams = AnalyticsParams & { needsCleanup: boolean };

const KEYS = ["from", "to", "group", "venueId", "sportId", "compare"] as const;

const single = (raw: RawParams, name: string): string | null => {
  const values = raw.getAll(name);
  return values.length === 1 ? values[0] : null;
};

const isGroup = (value: string | null): value is AnalyticsGroup =>
  value !== null && (ANALYTICS_GROUPS as readonly string[]).includes(value);

/** Nhóm độ chia hợp lệ cho khoảng (BR-05). */
export const isGroupAllowed = (group: AnalyticsGroup, days: number): boolean =>
  group !== "day" || days <= MAX_DAY_GROUP_DAYS;

/** Khoảng ngày hợp lệ (cả hai ô đã đúng dạng, trong phạm vi và không quá 366 ngày). */
export function isValidRange(from: string, to: string): boolean {
  if (!isAdminDate(from) || !isAdminDate(to) || to < from) return false;
  return daysBetween(from, to) <= MAX_ANALYTICS_DAYS;
}

export function parseAnalyticsParams(raw: RawParams, today: string): ParsedAnalyticsParams {
  const fromText = single(raw, "from");
  const toText = single(raw, "to");
  const rangeOk = fromText !== null && toText !== null && isValidRange(fromText, toText);
  const range = rangeOk ? { from: fromText, to: toText } : quickPeriod(DEFAULT_PERIOD_KEY, today);
  const days = daysBetween(range.from, range.to);

  const groupText = single(raw, "group");
  const group: AnalyticsGroup =
    isGroup(groupText) && isGroupAllowed(groupText, days) ? groupText : autoGroup(days);

  const venueText = single(raw, "venueId");
  const sportText = single(raw, "sportId");
  const venueId = venueText !== null && isPositiveIntString(venueText) ? Number(venueText) : null;
  const sportId = sportText !== null && isPositiveIntString(sportText) ? Number(sportText) : null;
  const compare = single(raw, "compare") !== "0";

  const parsed: AnalyticsParams = { ...range, group, venueId, sportId, compare };
  // Dạng chuẩn: từng khoá phải có đúng một giá trị chuẩn (hoặc vắng mặt khi không ghi)
  const canonical = new URLSearchParams(analyticsQuery(parsed));
  const needsCleanup = KEYS.some((key) => {
    const present = raw.getAll(key);
    const expected = canonical.getAll(key);
    return present.length !== expected.length || present.some((v, i) => v !== expected[i]);
  });
  return { ...parsed, needsCleanup };
}

/** Chuỗi query của trang (không "?"), thứ tự cố định; `compare` chỉ ghi khi tắt. */
export function analyticsQuery(params: AnalyticsParams): string {
  const search = new URLSearchParams({
    from: params.from,
    to: params.to,
    group: params.group,
  });
  if (params.venueId !== null) search.set("venueId", String(params.venueId));
  if (params.sportId !== null) search.set("sportId", String(params.sportId));
  if (!params.compare) search.set("compare", "0");
  return search.toString();
}

export const analyticsHref = (params: AnalyticsParams): string =>
  `${ANALYTICS_PATH}?${analyticsQuery(params)}`;

/** Query gửi lên API đọc (A1, A3, A4): không có group, compare. */
export function rangeApiQuery(
  p: Pick<AnalyticsParams, "from" | "to" | "venueId" | "sportId">,
): string {
  const search = new URLSearchParams({ from: p.from, to: p.to });
  if (p.venueId !== null) search.set("venueId", String(p.venueId));
  if (p.sportId !== null) search.set("sportId", String(p.sportId));
  return search.toString();
}

/** Link "Nhập chi phí" của cảnh báo (AC-04.5). */
export function expensesHref(month: string, venueId: number | null): string {
  const search = new URLSearchParams({ month });
  if (venueId !== null) search.set("venueId", String(venueId));
  return `${EXPENSES_PATH}?${search.toString()}`;
}
