import { formatVnd } from "@/lib/format";
import { MAX_INT_ID, MAX_PAGE } from "@/lib/validation/venue-rules";
import { isBrowseDate } from "./dates";

// Tham số URL của /venues và ô tìm trang chủ (design venue-browse 2.1, 4.2, 4.3).
// Web lọc MỀM: tham số sai bị bỏ (AC-02.6), không báo lỗi; API kiểm CHẶT (400). Hằng số giống
// api/src/modules/browse/browse.schema.ts – browse.parity.test.ts chạy cùng bộ ca qua hai bên.

export { MAX_DAYS_AHEAD } from "./dates";

/** Số cụm mỗi trang (Q11, giống PAGE_SIZE của API). */
export const PAGE_SIZE = 12;
export const MAX_PRICE = 10_000_000;
export const PRICE_STEP = 1_000;
export const TIME_PATTERN = /^(?:[01]\d|2[0-3]):(?:00|30)$/;
export const QUERY_MIN = 2;
export const QUERY_MAX = 100;

/** Mốc lọc giá "Đến …" (TL-4). Web chỉ nhận đúng các mốc này. */
export const PRICE_OPTIONS = [100_000, 150_000, 200_000, 300_000] as const;

export const priceOptionLabel = (price: number): string => `Đến ${formatVnd(price)}`;

const pad = (n: number) => String(n).padStart(2, "0");

/** Mốc giờ ô tìm / bộ lọc: 05:00 … 23:00 bước 30 phút (TL-8) – 37 mốc. */
export const TIME_OPTIONS: readonly string[] = Array.from({ length: 37 }, (_, i) => {
  const minutes = 5 * 60 + i * 30;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
});

export type VenueSearch = {
  sport?: number;
  q?: string;
  maxPrice?: number;
  date?: string;
  time?: string;
  page: number;
};

export type RawSearchParams = Record<string, string | string[] | undefined>;

/** Chỉ nhận 1 giá trị chuỗi không rỗng; mảng (?sport=1&sport=2) hoặc ô trống → bỏ. */
const single = (value: string | string[] | undefined): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** Số nguyên viết bằng chữ số thập phân (không nhận "1e3", "0x10", " 1 "). */
const toInt = (value: string | undefined): number | undefined =>
  value !== undefined && /^\d{1,10}$/.test(value) ? Number(value) : undefined;

/** Từ khoá: NFC + trim; 2–100 ký tự (Q3b), ngoài khoảng → bỏ. */
export const normalizeQuery = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const q = value.normalize("NFC").trim();
  return q.length >= QUERY_MIN && q.length <= QUERY_MAX ? q : undefined;
};

/**
 * Đọc `searchParams` của /venues, bỏ tham số sai (AC-02.6): môn không có trong `sportIds`, từ khoá
 * ngoài 2–100 ký tự, giá không thuộc mốc, ngày ngoài 14 ngày, giờ không phải mốc 30 phút, giờ không
 * có ngày, trang < 1. Luôn bỏ `minPrice` (Q-QA-08). Không ném lỗi.
 */
export function parseVenueSearch(
  params: RawSearchParams,
  { sportIds, now = new Date() }: { sportIds: readonly number[]; now?: Date },
): VenueSearch {
  const result: VenueSearch = { page: 1 };

  const sport = toInt(single(params.sport));
  if (sport !== undefined && sport >= 1 && sport <= MAX_INT_ID && sportIds.includes(sport)) {
    result.sport = sport;
  }

  const q = normalizeQuery(single(params.q));
  if (q !== undefined) result.q = q;

  const maxPrice = toInt(single(params.maxPrice));
  if (maxPrice !== undefined && (PRICE_OPTIONS as readonly number[]).includes(maxPrice)) {
    result.maxPrice = maxPrice;
  }

  const date = single(params.date);
  if (date !== undefined && isBrowseDate(date, now)) result.date = date;

  const time = single(params.time);
  if (time !== undefined && TIME_PATTERN.test(time) && result.date !== undefined) {
    result.time = time;
  }

  const page = toInt(single(params.page));
  if (page !== undefined && page >= 1 && page <= MAX_PAGE) result.page = page;

  return result;
}

/**
 * Chuỗi query (không có "?") theo thứ tự cố định: sport, q, maxPrice, date, time, page.
 * Bỏ trường không có giá trị; `page = 1` không ghi ra (AC-01.2).
 */
export function buildVenueSearch(search: Partial<VenueSearch>): string {
  const params = new URLSearchParams();
  if (search.sport !== undefined) params.set("sport", String(search.sport));
  if (search.q) params.set("q", search.q);
  if (search.maxPrice !== undefined) params.set("maxPrice", String(search.maxPrice));
  if (search.date) params.set("date", search.date);
  if (search.time && search.date) params.set("time", search.time);
  if (search.page !== undefined && search.page > 1) params.set("page", String(search.page));
  // ":" hợp lệ trong query (RFC 3986): giữ "time=18:00" dễ đọc thay vì "18%3A00" (AC-01.2)
  return params.toString().replace(/%3A/gi, ":");
}

/** "/venues" hoặc "/venues?…". */
export const venuesHref = (search: Partial<VenueSearch>): string => {
  const query = buildVenueSearch(search);
  return query ? `/venues?${query}` : "/venues";
};

/** Số bộ lọc đang dùng (nút "Bộ lọc (2)"); ngày + giờ tính 2. Không tính trang. */
export const activeFilterCount = (search: VenueSearch): number =>
  [search.sport, search.q, search.maxPrice, search.date, search.time].filter(
    (value) => value !== undefined,
  ).length;

export const hasFilters = (search: VenueSearch): boolean => activeFilterCount(search) > 0;

// ----- Form bộ lọc / ô tìm (giá trị chuỗi của ô chọn) -----

/** Giá trị ô chọn "Tất cả môn", "Giờ bất kỳ", "Tất cả" (giá). Radix Select không nhận chuỗi rỗng;
 * gửi form không JS thì parseVenueSearch tự bỏ giá trị này. */
export const ANY = "all";

export type FilterValues = {
  q: string;
  sport: string;
  maxPrice: string;
  date: string;
  time: string;
};

/** Giá trị form từ bộ lọc đang dùng; `defaultDate` dùng khi URL chưa có ngày (ô tìm trang chủ). */
export const toFilterValues = (search: Partial<VenueSearch>, defaultDate = ANY): FilterValues => ({
  q: search.q ?? "",
  sport: search.sport !== undefined ? String(search.sport) : ANY,
  maxPrice: search.maxPrice !== undefined ? String(search.maxPrice) : ANY,
  date: search.date ?? defaultDate,
  time: search.time ?? ANY,
});

/** Form → bộ lọc (về trang 1). Bỏ giờ khi không chọn ngày. */
export const fromFilterValues = (values: FilterValues): VenueSearch => {
  const pick = (value: string) => (value === ANY || value === "" ? undefined : value);
  const date = pick(values.date);
  const q = values.q.normalize("NFC").trim();
  return {
    sport: pick(values.sport) !== undefined ? Number(values.sport) : undefined,
    q: q === "" ? undefined : q,
    maxPrice: pick(values.maxPrice) !== undefined ? Number(values.maxPrice) : undefined,
    date,
    time: date ? pick(values.time) : undefined,
    page: 1,
  };
};
