// Chủ đề theo mùa (seasonal-themes, ADR-0025). Phần thuần (không React, không DOM) để test được và để
// script `<head>` (lib/season-init.ts) giữ cùng quy tắc. Danh mục chủ đề nằm ở đây và ở API
// (api/src/modules/seasonal-themes/seasonal-themes.catalog.ts); DB chỉ lưu phần Quản lý ghi đè.
//
// Thêm chủ đề mới (TQ-4), 3 bước: (1) thêm vào danh mục API; (2) thêm khối `season:<id>` trong
// globals.css (≤ 2 KB) và file `public/themes/<id>.css`; (3) thêm vào SEASON_CATALOG_WEB bên dưới.
// Chủ đề theo âm lịch (Tết) thêm một bước: bảng ngày trong lib/tet-calendar.ts (tet-theme mục 9); danh
// mục ghi `calendar: "LUNAR"` và không có ngày.
import { CONFETTI_SEEN_PREFIX } from "./season-keys";
import {
  currentOrNextTet,
  inTetWindow,
  tetWindowOf,
  vnDateKey,
  type DateKey,
} from "./tet-calendar";

export type SeasonId = "noel" | "tet";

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

type SeasonBase = {
  id: SeasonId;
  mode: SeasonMode;
  scope: SeasonScope;
  /** Số nhỏ = ưu tiên cao (BR-04). */
  priority: number;
};

/** Chủ đề theo ngày dương cố định, lặp hằng năm (Noel). */
export type FixedSeasonConfig = SeasonBase & {
  calendar?: undefined;
  start: MonthDay;
  end: MonthDay;
};

/** Chủ đề theo âm lịch (Tết): khoảng ngày tính từ lib/tet-calendar.ts, không có `start` / `end`. */
export type LunarSeasonConfig = SeasonBase & { calendar: "LUNAR" };

/** Cấu hình đang có hiệu lực của một chủ đề (dạng API công khai trả về). */
export type SeasonConfig = FixedSeasonConfig | LunarSeasonConfig;

export const isLunarConfig = (config: { calendar?: unknown }): config is LunarSeasonConfig =>
  config.calendar === "LUNAR";

/** Khoảng hiện chủ đề, tính cả hai đầu. `end` trước `start` nghĩa là vắt qua năm mới. */
export type SeasonWindow = { start: MonthDay; end: MonthDay };

/** Khoảng hiện tối đa, tính cả hai đầu (Q3). Khớp SEASON_MAX_DAYS của API. */
export const SEASON_MAX_DAYS = 62;

/**
 * Hiệu ứng rơi toàn trang (design 4.2): tuyết hoặc cánh hoa. Số lượng tối đa và loại `/account/*` của Tết
 * (30 / 15 cánh, bỏ `/account/*`) thêm ở PR2 cùng `season-fall.tsx`; PR1 chỉ cần biết loại để không
 * rắc tuyết Noel khi đang Tết.
 */
export type SeasonFall = { kind: "snow" | "petal" };

type CatalogBase = {
  id: SeasonId;
  /** Tên hiển thị ở màn hình cài đặt. */
  name: string;
  fall: SeasonFall;
};

/** Chủ đề theo ngày dương cố định (Noel): mặc định có khoảng ngày. */
export type FixedCatalogEntry = CatalogBase & {
  calendar?: undefined;
  defaults: {
    mode: SeasonMode;
    scope: SeasonScope;
    priority: number;
    start: MonthDay;
    end: MonthDay;
  };
};

/** Chủ đề âm lịch (Tết): không có ngày, khoảng hiện lấy từ lib/tet-calendar.ts. */
export type LunarCatalogEntry = CatalogBase & {
  calendar: "LUNAR";
  defaults: { mode: SeasonMode; scope: SeasonScope; priority: number };
};

export type SeasonCatalogEntry = FixedCatalogEntry | LunarCatalogEntry;

/**
 * Danh mục phía web: mã chủ đề có tài nguyên (CSS, hình) trong web. Mã lạ từ API bị bỏ. Câu mô tả từng
 * mức (BR-08) nằm ở features/seasonal-themes/schema.ts, không ở đây, để bundle chung không mang chuỗi
 * chỉ dùng ở màn hình cài đặt.
 */
export const SEASON_CATALOG_WEB: readonly SeasonCatalogEntry[] = [
  {
    id: "tet",
    name: "Tết",
    calendar: "LUNAR",
    fall: { kind: "petal" },
    defaults: { mode: "AUTO", scope: "TOGGLE", priority: 0 },
  },
  {
    id: "noel",
    name: "Noel",
    fall: { kind: "snow" },
    defaults: {
      mode: "AUTO",
      scope: "TOGGLE",
      start: { month: 12, day: 1 },
      end: { month: 1, day: 6 },
      priority: 1,
    },
  },
];

const defaultConfigOf = (entry: SeasonCatalogEntry): SeasonConfig =>
  entry.calendar === "LUNAR"
    ? { id: entry.id, ...entry.defaults, calendar: "LUNAR" }
    : { id: entry.id, ...entry.defaults };

/**
 * Cấu hình dùng khi API lỗi / quá hạn / sai dạng (BR-06): Noel tự động 01/12 → 06/01 và Tết tự động theo
 * bảng ngày trong code, cả hai chỉ nút gạt.
 */
export const DEFAULT_SEASONS: readonly SeasonConfig[] = SEASON_CATALOG_WEB.map(defaultConfigOf);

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
export function dayOfYear({ month, day }: MonthDay): number {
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
const isShowing = (config: SeasonConfig, now: Date) =>
  config.mode === "ON" ||
  (config.mode === "AUTO" &&
    (isLunarConfig(config) ? inTetWindow(now) : inWindow(vnMonthDay(now), config)));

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
  const showing = seasons.filter((config) => isShowing(config, now)).sort(compareSeasonPriority);
  return showing[0] ?? null;
}

/** Mã chủ đề đang hiện, hoặc null nếu ngoài mùa. */
export function activeSeason(
  now: Date,
  seasons: readonly SeasonConfig[] = DEFAULT_SEASONS,
): SeasonId | null {
  return resolveSeason(now, seasons)?.id ?? null;
}

/** Khi bảng ngày Tết đã hết (AC-01.4). */
export const TET_TABLE_EXHAUSTED =
  "Chưa có ngày Tết các năm sau trong hệ thống – Tết sẽ không tự hiện. Cần cập nhật bảng ngày Tết";

/**
 * `dd/MM/yyyy` từ ngày dạng YYYYMMDD. Cố ý KHÔNG nằm trong lib/format.ts: file này nằm trong bundle chung
 * (script <head>, season-runtime), còn format.ts kéo Intl và các hàm khác chỉ cần ở trang riêng; hàm này chỉ
 * có hai chỗ dùng (trạng thái chủ đề và thẻ Tết ở /admin/settings).
 */
export const formatDateKey = (value: DateKey): string =>
  `${pad2(value % 100)}/${pad2(Math.floor(value / 100) % 100)}/${Math.floor(value / 10000)}`;

/** Dòng trạng thái ở màn hình cài đặt (tính ở trình duyệt, cùng hàm với script `<head>`, BR-02). */
export function themeStatus(config: SeasonConfig, now: Date = new Date()): string {
  if (config.mode === "OFF") return "Đang tắt";
  if (config.mode === "ON") return "Luôn bật, không theo ngày";
  if (isLunarConfig(config)) {
    const entry = currentOrNextTet(now);
    if (!entry) return TET_TABLE_EXHAUSTED;
    const { start, end } = tetWindowOf(entry);
    return vnDateKey(now) < start
      ? `Chưa tới mùa, bắt đầu ${formatDateKey(start)}`
      : `Đang hiện từ ${formatDateKey(start)} đến ${formatDateKey(end)}`;
  }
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
export type OverlapInput = {
  mode: SeasonMode;
  calendar?: "LUNAR";
  start?: MonthDay;
  end?: MonthDay;
};

/** Khoảng dd/MM của Tết đang / sắp tới (năm không có trong bảng → null). */
export function lunarWindow(now: Date): SeasonWindow | null {
  const entry = currentOrNextTet(now);
  if (!entry) return null;
  const { start, end } = tetWindowOf(entry);
  const md = (k: DateKey): MonthDay => ({ month: Math.floor(k / 100) % 100, day: k % 100 });
  return { start: md(start), end: md(end) };
}

export function overlapDays(
  a: OverlapInput,
  b: OverlapInput,
  now: Date = new Date(),
): SeasonWindow | null {
  if (a.mode === "OFF" || b.mode === "OFF") return null;
  const span = (c: OverlapInput): Set<number> => {
    const days = new Set<number>();
    if (c.mode === "ON") {
      for (let d = 1; d <= DAYS_IN_YEAR; d++) days.add(d);
      return days;
    }
    const window = c.calendar === "LUNAR" ? lunarWindow(now) : { start: c.start, end: c.end };
    if (!window?.start || !window.end) return days;
    const s = dayOfYear(window.start);
    const length = seasonLength(window.start, window.end);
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

/** Cánh hoa rơi của Tết (BR-09): tối đa 30 / 15 cánh; ở `/` cảnh Hero đã có cánh riêng nên lớp toàn trang chỉ thêm 8 / 6. */
export const PETAL_MAX = { desktop: 30, mobile: 15, homeDesktop: 8, homeMobile: 6 } as const;

/** Tết không rắc cánh hoa ở `/account/*` (BR-09). */
export const isAccountPath = (pathname: string): boolean =>
  pathname === "/account" || pathname.startsWith("/account/");

/** Tiền tố khoá sessionStorage nhớ "đã bắn confetti" cho một đơn / chuỗi (Q14). */
export { CONFETTI_SEEN_PREFIX };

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
  if (!Number.isInteger(c.priority)) return null;
  // Chủ đề âm lịch: không có ngày (nếu có thì bỏ qua, ngày tính từ bảng trong code)
  if (entry.calendar === "LUNAR") {
    return {
      id: entry.id,
      mode: c.mode as SeasonMode,
      scope: c.scope as SeasonScope,
      priority: c.priority as number,
      calendar: "LUNAR",
    };
  }
  if (!isValidMonthDay(c.start) || !isValidMonthDay(c.end)) return null;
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
 * phần tử hợp lệ nào (hoặc không phải mảng) → DEFAULT_SEASONS (AC-02.6, AC-04.3). Mã trong danh mục mà
 * danh sách thiếu (API cũ chưa có `tet`) được điền bằng cấu hình mặc định (tet-theme AC-02.5).
 */
export function sanitizeSeasons(raw: unknown): SeasonConfig[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SEASONS];
  const valid = raw
    .map(parseSeasonConfig)
    .filter((config): config is SeasonConfig => config !== null);
  if (valid.length === 0) return [...DEFAULT_SEASONS];
  for (const fallback of DEFAULT_SEASONS) {
    if (!valid.some((config) => config.id === fallback.id)) valid.push(fallback);
  }
  return valid;
}
