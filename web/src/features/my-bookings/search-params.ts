import { MY_BOOKING_TABS, type MyBookingTab } from "./types";

// Tham số URL của /account/bookings (design my-account 4.1): ?tab=upcoming|past|cancelled&page=N.
// Lọc MỀM, không ném lỗi: tab sai (hoặc lặp) → "upcoming" và bỏ luôn page (trang 1, Q-QA-03);
// tab thiếu → "upcoming", page vẫn đọc; page không phải chữ số / < 1 → 1. Trang quá lớn do API kẹp.

/** Đọc từ URLSearchParams (trình duyệt) hoặc searchParams đã chuẩn hoá. */
export type RawParams = { getAll: (name: string) => string[] };

export type MyBookingsParams = { tab: MyBookingTab; page: number };

export const DEFAULT_TAB: MyBookingTab = "upcoming";

/** Giống MAX_PAGE của API: lớn hơn thì API trả 400, nên coi như sai → trang 1. */
const MAX_PAGE = 1000;

const isTab = (value: string): value is MyBookingTab =>
  (MY_BOOKING_TABS as readonly string[]).includes(value);

function parsePage(values: string[]): number {
  if (values.length !== 1 || !/^\d+$/.test(values[0])) return 1;
  const page = Number(values[0]);
  return page >= 1 && page <= MAX_PAGE ? page : 1;
}

export function parseMyBookingsParams(params: RawParams): MyBookingsParams {
  const tabs = params.getAll("tab");
  if (tabs.length === 0) return { tab: DEFAULT_TAB, page: parsePage(params.getAll("page")) };
  if (tabs.length !== 1 || !isTab(tabs[0])) return { tab: DEFAULT_TAB, page: 1 };
  return { tab: tabs[0], page: parsePage(params.getAll("page")) };
}

export const MY_BOOKINGS_PATH = "/account/bookings";

/** Đường dẫn của một tab / trang: tab mặc định và trang 1 không ghi lên URL. */
export function myBookingsHref({ tab, page }: MyBookingsParams): string {
  const params = new URLSearchParams();
  if (tab !== DEFAULT_TAB) params.set("tab", tab);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${MY_BOOKINGS_PATH}?${query}` : MY_BOOKINGS_PATH;
}

/** Đổi tab luôn về trang 1 (AC-01.2). */
export const tabHref = (tab: MyBookingTab): string => myBookingsHref({ tab, page: 1 });
