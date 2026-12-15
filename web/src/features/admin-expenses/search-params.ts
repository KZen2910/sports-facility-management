import { isPositiveIntString } from "@/lib/validation/admin-bookings";
import { monthInAllowedRange } from "@/lib/validation/expenses";

// Tham số URL của /admin/analytics/expenses (design 4, AC-05.1): `month` (yyyy-MM, từ 01/2000 tới
// tháng hiện tại + 1) và `venueId` tuỳ chọn. Đọc MỀM: sai → tháng hiện tại / tất cả cụm; `needsCleanup`
// để trang replaceState bỏ tham số sai. Tháng hiện tại không ghi lên URL khi URL chưa có.

export type RawParams = { getAll: (name: string) => string[] };
export const EXPENSES_BASE = "/admin/analytics/expenses";

export type ExpensesParams = { month: string; venueId: number | null };

export function parseExpensesParams(
  raw: RawParams,
  todayVn: string,
): ExpensesParams & { needsCleanup: boolean } {
  const monthValues = raw.getAll("month");
  const venueValues = raw.getAll("venueId");
  const monthOk = monthValues.length === 1 && monthInAllowedRange(monthValues[0], todayVn);
  const month = monthOk ? monthValues[0] : todayVn.slice(0, 7);
  const venueOk = venueValues.length === 1 && isPositiveIntString(venueValues[0]);
  const venueId = venueOk ? Number(venueValues[0]) : null;
  const monthClean = monthValues.length === 0 || monthOk;
  const venueClean = venueValues.length === 0 || (venueOk && venueValues[0] === String(venueId));
  return { month, venueId, needsCleanup: !monthClean || !venueClean };
}

export function expensesHref({ month, venueId }: ExpensesParams): string {
  const search = new URLSearchParams({ month });
  if (venueId !== null) search.set("venueId", String(venueId));
  return `${EXPENSES_BASE}?${search.toString()}`;
}
