// Chủ đề theo mùa (seasonal-themes, ADR-0025). Phần thuần (không React, không DOM) để test được và để
// script `<head>` (lib/season-init.ts) giữ cùng quy tắc. Danh mục chủ đề nằm ở đây và ở API
// (api/src/modules/seasonal-themes/seasonal-themes.catalog.ts); DB chỉ lưu phần Quản lý ghi đè.
//
// Thêm chủ đề mới (TQ-4), 3 bước: (1) thêm vào danh mục API; (2) thêm khối `season:<id>` trong
// globals.css (≤ 2 KB) và file `public/themes/<id>.css`; (3) thêm vào SEASON_CATALOG_WEB bên dưới.

export type SeasonId = "noel";

/** Ngày trong năm theo lịch Việt Nam (tháng 1–12), không có năm. */
export type MonthDay = { month: number; day: number };

/** Tự động theo lịch / Luôn bật / Tắt (BR-02). */
export type SeasonMode = "AUTO" | "ON" | "OFF";

/** Chỉ nút gạt / Cả trang / Cả trang + hiệu ứng (BR-04). */
export type SeasonScope = "TOGGLE" | "SITE" | "SITE_FX";

/** Giá trị gắn lên `<html data-season-scope>`; dùng chung với script `<head>`. */
export const SCOPE_ATTR = { TOGGLE: "toggle", SITE: "site", SITE_FX: "site_fx" } as const;
export type SeasonScopeAttr = (typeof SCOPE_ATTR)[SeasonScope];

export const SEASON_MODES: readonly SeasonMode[] = ["AUTO", "ON", "OFF"];
export const SEASON_SCOPES: readonly SeasonScope[] = ["TOGGLE", "SITE", "SITE_FX"];

/** Cấu hình đang có hiệu lực của một chủ đề (dạng API công khai trả về). */
export type SeasonConfig = {
  id: SeasonId;
  mode: SeasonMode;
  scope: SeasonScope;
  start: MonthDay;
  end: MonthDay;
  /** Số nhỏ = ưu tiên cao (BR-04). */
  priority: number;
};

/** Khoảng hiện chủ đề, tính cả hai đầu. `end` trước `start` nghĩa là vắt qua năm mới. */
export type SeasonWindow = Pick<SeasonConfig, "start" | "end">;

/** Khoảng hiện tối đa, tính cả hai đầu (Q3). Khớp SEASON_MAX_DAYS của API. */
export const SEASON_MAX_DAYS = 62;

export type SeasonCatalogEntry = {
  id: SeasonId;
  /** Tên hiển thị ở màn hình cài đặt. */
  name: string;
  defaults: Pick<SeasonConfig, "mode" | "scope" | "start" | "end" | "priority">;
};

/** Danh mục phía web: mã chủ đề có tài nguyên (CSS, hình) trong web. Mã lạ từ API bị bỏ. */
export const SEASON_CATALOG_WEB: readonly SeasonCatalogEntry[] = [
  {
    id: "noel",
    name: "Noel",
    defaults: {
      mode: "AUTO",
      scope: "TOGGLE",
      start: { month: 12, day: 1 },
      end: { month: 1, day: 6 },
      priority: 1,
    },
  },
];

/** Cấu hình dùng khi API lỗi / quá hạn / sai dạng (BR-06): Noel tự động 01/12 → 06/01, chỉ nút gạt. */
export const DEFAULT_SEASONS: readonly SeasonConfig[] = SEASON_CATALOG_WEB.map((entry) => ({
  id: entry.id,
  ...entry.defaults,
}));

// ---------------------------------------------------------------------------------------------
// Ngày tháng (lịch Việt Nam, năm thường)

/** Số ngày mỗi tháng trong năm thường: 29/02 không hợp lệ (BR-03). */
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const DAYS_IN_YEAR = 365;

export function isValidMonthDay(value: unknown): value is MonthDay {
  if (typeof value !== "object" || value === null) return false;
  const { month, day } = value as Record<string, unknown>;
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  const m = month as number;
  const d = day as number;
  return m >= 1 && m <= 12 && d >= 1 && d <= DAYS_IN_MONTH[m - 1];
}

/** Thứ tự ngày trong năm thường, 1–365. */
function dayOfYear({ month, day }: MonthDay): number {
  let total = day;
  for (let m = 0; m < month - 1; m++) total += DAYS_IN_MONTH[m];
  return total;
}

function fromDayOfYear(index: number): MonthDay {
  let remaining = index;
  for (let m = 0; m < 12; m++) {
    if (remaining <= DAYS_IN_MONTH[m]) return { month: m + 1, day: remaining };
    remaining -= DAYS_IN_MONTH[m];
  }
  return { month: 12, day: 31 };
}

/** Độ dài khoảng, tính cả hai đầu; vắt năm: 365 − s + e + 1. */
export function seasonLength(start: MonthDay, end: MonthDay): number {
  const s = dayOfYear(start);
  const e = dayOfYear(end);
  return s <= e ? e - s + 1 : DAYS_IN_YEAR - s + e + 1;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `dd/MM`, không có năm. */
export const formatMonthDay = ({ month, day }: MonthDay): string => `${pad2(day)}/${pad2(month)}`;

/** Việt Nam không đổi giờ mùa hè: luôn UTC+7. */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Ngày theo giờ Việt Nam của một thời điểm (không phụ thuộc múi giờ máy chạy). */
export function vnMonthDay(now: Date): MonthDay {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return { month: vn.getUTCMonth() + 1, day: vn.getUTCDate() };
}

const key = ({ month, day }: MonthDay) => month * 100 + day;

/**
 * Ngày `today` có thuộc khoảng không, tính cả ngày kết thúc. So khớp theo cặp (tháng, ngày): 29/02
 * của năm nhuận nằm sau 28/02 nên không thuộc 01/02–28/02 (Q18).
 */
export function inWindow(today: MonthDay, window: SeasonWindow): boolean {
  const t = key(today);
  const s = key(window.start);
  const e = key(window.end);
  return s <= e ? t >= s && t <= e : t >= s || t <= e;
}

// ---------------------------------------------------------------------------------------------
// Chọn chủ đề đang hiện

/** Chủ đề đủ điều kiện hiện lúc này: `ON`, hoặc `AUTO` và hôm nay (giờ VN) nằm trong khoảng. */
const isShowing = (config: SeasonConfig, today: MonthDay) =>
  config.mode === "ON" || (config.mode === "AUTO" && inWindow(today, config));

/** Thứ tự thắng khi hai chủ đề cùng hiện: `ON` trước `AUTO`, rồi `priority` nhỏ hơn (BR-04). */
export const compareSeasonPriority = (
  a: Pick<SeasonConfig, "mode" | "priority">,
  b: Pick<SeasonConfig, "mode" | "priority">,
): number => (a.mode === "ON" ? 0 : 1) - (b.mode === "ON" ? 0 : 1) || a.priority - b.priority;

/**
 * Chủ đề đang hiện (tối đa 1, BR-04): `ON` thắng `AUTO`; cùng chế độ thì `priority` nhỏ hơn thắng.
 * `OFF` không bao giờ hiện.
 */
export function resolveSeason(
  now: Date,
  seasons: readonly SeasonConfig[] = DEFAULT_SEASONS,
): SeasonConfig | null {
  const today = vnMonthDay(now);
  const showing = seasons.filter((config) => isShowing(config, today)).sort(compareSeasonPriority);
  return showing[0] ?? null;
}

/** Mã chủ đề đang hiện, hoặc null nếu ngoài mùa. */
export function activeSeason(
  now: Date,
  seasons: readonly SeasonConfig[] = DEFAULT_SEASONS,
): SeasonId | null {
  return resolveSeason(now, seasons)?.id ?? null;
}

/** Dòng trạng thái ở màn hình cài đặt (tính ở trình duyệt, cùng hàm với script `<head>`, BR-02). */
export function themeStatus(config: SeasonConfig, now: Date = new Date()): string {
  if (config.mode === "OFF") return "Đang tắt";
  if (config.mode === "ON") return "Luôn bật, không theo ngày";
  const from = formatMonthDay(config.start);
  const to = formatMonthDay(config.end);
  if (!inWindow(vnMonthDay(now), config)) return `Chưa tới mùa, bắt đầu ${from}`;
  const wraps = key(config.end) < key(config.start);
  return `Đang hiện từ ${from} đến ${to}${wraps ? " năm sau" : ""}`;
}

/**
 * Khoảng ngày hai chủ đề cùng hiện (AC-04.2), hoặc null nếu không trùng. `ON` được tính là hiện mọi
 * ngày; `OFF` không bao giờ trùng.
 */
export function overlapDays(
  a: Pick<SeasonConfig, "mode" | "start" | "end">,
  b: Pick<SeasonConfig, "mode" | "start" | "end">,
): SeasonWindow | null {
  if (a.mode === "OFF" || b.mode === "OFF") return null;
  const span = (c: Pick<SeasonConfig, "mode" | "start" | "end">): Set<number> => {
    const days = new Set<number>();
    if (c.mode === "ON") {
      for (let d = 1; d <= DAYS_IN_YEAR; d++) days.add(d);
      return days;
    }
    const s = dayOfYear(c.start);
    const length = seasonLength(c.start, c.end);
    for (let i = 0; i < length; i++) days.add(((s - 1 + i) % DAYS_IN_YEAR) + 1);
    return days;
  };
  const left = span(a);
  const common = [...span(b)].filter((d) => left.has(d)).sort((x, y) => x - y);
  if (common.length === 0) return null;
  // Điểm đầu của khoảng chung: ngày không có ngày liền trước cũng chung (xử lý vắt năm).
  const set = new Set(common);
  const first = common.find((d) => !set.has(d === 1 ? DAYS_IN_YEAR : d - 1)) ?? common[0];
  const last = common.find((d) => !set.has(d === DAYS_IN_YEAR ? 1 : d + 1)) ?? common.at(-1)!;
  return { start: fromDayOfYear(first), end: fromDayOfYear(last) };
}

// ---------------------------------------------------------------------------------------------
// Khu vực, tuyết, confetti

/** `back` = `/admin*`, `/staff*` (khu làm việc: không tuyết), còn lại `public` (BR-08, BR-11). */
export type SeasonArea = "public" | "back";

export function seasonArea(pathname: string): SeasonArea {
  const first = pathname.split("/")[1] ?? "";
  return first === "admin" || first === "staff" ? "back" : "public";
}

/** Số bông tuyết tối đa (Q12). */
export const SNOW_MAX = { desktop: 50, mobile: 25 } as const;
export const SNOW_MOBILE_QUERY = "(max-width: 640px)";

/** Tiền tố khoá sessionStorage nhớ "đã bắn confetti" cho một đơn / chuỗi (Q14). */
export const CONFETTI_SEEN_PREFIX = "sfc-confetti:";

export const confettiKey = (kind: "booking" | "series", id: number): string =>
  `${CONFETTI_SEEN_PREFIX}${kind}:${id}`;

/**
 * Đã tới lượt bắn confetti cho khoá này chưa? Lần đầu: ghi khoá rồi trả true; các lần sau trả false.
 * Storage ném lỗi (bị chặn) → false: không bắn còn hơn bắn lặp (design 4.6). Chỉ gọi sau khi đã kiểm
 * mọi điều kiện khác (Q19): khoá chỉ được ghi khi thật sự bắn.
 */
export function shouldFireConfetti(
  storage: Pick<Storage, "getItem" | "setItem">,
  confettiStorageKey: string,
): boolean {
  try {
    if (storage.getItem(confettiStorageKey) !== null) return false;
    storage.setItem(confettiStorageKey, "1");
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Đọc cấu hình từ nguồn bên ngoài (API, JSON nhúng, sessionStorage)

/**
 * Một phần tử cấu hình hợp lệ (mã trong danh mục, scope / chế độ / ngày đúng), hoặc null. Viết tay (không
 * zod, để không vào bundle chung) và cùng quy tắc với `ok()` trong SEASON_INIT_SCRIPT; test so khớp
 * (season-init.test.ts).
 */
export function parseSeasonConfig(item: unknown): SeasonConfig | null {
  if (typeof item !== "object" || item === null) return null;
  const c = item as Record<string, unknown>;
  const entry = SEASON_CATALOG_WEB.find((e) => e.id === c.id);
  if (!entry) return null;
  if (!SEASON_MODES.includes(c.mode as SeasonMode)) return null;
  if (!SEASON_SCOPES.includes(c.scope as SeasonScope)) return null;
  if (!isValidMonthDay(c.start) || !isValidMonthDay(c.end)) return null;
  if (!Number.isInteger(c.priority)) return null;
  return {
    id: entry.id,
    mode: c.mode as SeasonMode,
    scope: c.scope as SeasonScope,
    start: { month: c.start.month, day: c.start.day },
    end: { month: c.end.month, day: c.end.day },
    priority: c.priority as number,
  };
}

/**
 * Lọc danh sách cấu hình: phần tử sai (mã lạ, scope lạ, ngày sai) bị bỏ, không ném lỗi. Không còn
 * phần tử hợp lệ nào (hoặc không phải mảng) → DEFAULT_SEASONS (AC-02.6, AC-04.3).
 */
export function sanitizeSeasons(raw: unknown): SeasonConfig[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SEASONS];
  const valid = raw
    .map(parseSeasonConfig)
    .filter((config): config is SeasonConfig => config !== null);
  return valid.length > 0 ? valid : [...DEFAULT_SEASONS];
}
