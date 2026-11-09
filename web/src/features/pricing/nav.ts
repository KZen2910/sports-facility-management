import { MAX_INT_ID } from "@/lib/validation/venues";
import { DEFAULT_DAY, isDayOfWeek, type DayOfWeek } from "./days";

// Lựa chọn của trang /admin/pricing nằm trên URL (design 4): ?venueId=&courtId=&day=
// F5 / chia sẻ link giữ nguyên cụm, sân con và ngày đang xem.

export type PricingUrlState = {
  /** null khi thiếu / sai → trang tự chọn cụm đầu tiên. */
  venueId: number | null;
  /** null khi thiếu / sai → trang tự chọn sân con đầu tiên của cụm. */
  courtId: number | null;
  day: DayOfWeek;
};

type SearchParamsLike = { get(name: string): string | null };

/** "12" → 12; "abc", "0", "1.5", quá INT → null. */
export function parseId(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id >= 1 && id <= MAX_INT_ID ? id : null;
}

/** "0".."6" → ngày; giá trị khác → Thứ 2. */
export function parseDay(raw: string | null): DayOfWeek {
  if (raw === null || !/^\d$/.test(raw)) return DEFAULT_DAY;
  const day = Number(raw);
  return isDayOfWeek(day) ? day : DEFAULT_DAY;
}

export function readPricingState(params: SearchParamsLike): PricingUrlState {
  return {
    venueId: parseId(params.get("venueId")),
    courtId: parseId(params.get("courtId")),
    day: parseDay(params.get("day")),
  };
}

/** Chuỗi query của trang; bỏ ngày mặc định (Thứ 2) cho URL gọn. */
export function pricingSearch(state: Partial<PricingUrlState>): string {
  const search = new URLSearchParams();
  if (state.venueId) search.set("venueId", String(state.venueId));
  if (state.courtId) search.set("courtId", String(state.courtId));
  if (state.day !== undefined && state.day !== DEFAULT_DAY) search.set("day", String(state.day));
  const text = search.toString();
  return text ? `?${text}` : "";
}

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

/** Sắp theo tên tự nhiên ("Sân 2" trước "Sân 10"), rồi theo mã. */
export const sortByName = <T extends { name: string; id: number }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => collator.compare(a.name, b.name) || a.id - b.id);

/**
 * Mục đang chọn: mã trên URL nếu có trong danh sách, ngược lại mục đầu tiên theo tên.
 * `missing` = URL có mã nhưng không còn trong danh sách (để báo "Không tìm thấy ...").
 */
export function pickItem<T extends { name: string; id: number }>(
  items: readonly T[],
  wanted: number | null,
): { item: T | undefined; missing: boolean } {
  const found = wanted === null ? undefined : items.find((i) => i.id === wanted);
  if (found) return { item: found, missing: false };
  return { item: sortByName(items)[0], missing: wanted !== null };
}
