// Điều kiện gợi ý lần đầu (US-02, design 4.8 / 4.9). TẦNG 0: nằm trong JS ban đầu của mọi trang nên giữ
// rất nhỏ, KHÔNG import config.ts / progress.ts (guided-tours.bundle.test.ts canh). Kiểm dạng dữ liệu
// bằng tay, không Zod; dữ liệu hỏng coi như chưa có (progress.ts sẽ ghi đè khi lưu).

export const TOURS_STORAGE_KEY = "sfc-tours:v1";
export const TOURS_STORAGE_VERSION = 1;
export const HINT_SESSION_KEY = "sfc-tour-hinted";
export const MAX_HINTS = 2;
/** Chờ sau khi trang tải xong rồi mới gợi ý (AC-02.1). */
export const HINT_DELAY_MS = 1500;

/** Trang không gợi ý: ẩn widget, hoặc đang điền form đặt sân (Q8). */
export const HINT_BLOCKED_PATHS = ["/staff/scan", "/offline", "/booking/new"] as const;

export function isHintPathAllowed(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return !(HINT_BLOCKED_PATHS as readonly string[]).includes(clean);
}

export type HintOwnerData = { hints: number; noHint: boolean; hasTours: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Đọc phần của một chủ từ chuỗi thô; sai dạng / sai phiên bản / chưa có → null (coi như chưa có). */
export function parseHintOwner(raw: string | null, owner: string): HintOwnerData | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.v !== TOURS_STORAGE_VERSION || !isRecord(data.owners)) return null;
    const entry = data.owners[owner];
    if (!isRecord(entry)) return null;
    const hints = typeof entry.hints === "number" && entry.hints >= 0 ? entry.hints : 0;
    return {
      hints,
      noHint: entry.noHint === true,
      hasTours: isRecord(entry.t) && Object.keys(entry.t).length > 0,
    };
  } catch {
    return null;
  }
}

/**
 * Có được gợi ý lần đầu không: chưa bị tắt, chưa đủ 2 lần và chưa mở bài nào (AC-02.3, AC-02.4).
 * Bộ nhớ trình duyệt dùng được hay không do `canRemember()` kiểm riêng.
 */
export function hintEligible(raw: string | null, owner: string): boolean {
  const data = parseHintOwner(raw, owner);
  if (!data) return true;
  return !data.noHint && data.hints < MAX_HINTS && !data.hasTours;
}

/** Thử ghi / xoá một khoá tạm: storage bị chặn (Safari riêng tư, đầy) thì không nhớ được → không gợi ý. */
export function canRemember(storage: Pick<Storage, "setItem" | "removeItem"> | null): boolean {
  if (!storage) return false;
  try {
    storage.setItem("sfc-tours:probe", "1");
    storage.removeItem("sfc-tours:probe");
    return true;
  } catch {
    return false;
  }
}

/** localStorage hoặc null khi bị chặn. */
export function safeLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Đã gợi ý trong phiên này chưa; sessionStorage lỗi → coi như rồi (không gợi ý, tránh gợi ý mỗi trang). */
export function hintedThisSession(owner: string): boolean {
  const storage = safeSessionStorage();
  if (!storage) return true;
  try {
    return storage.getItem(HINT_SESSION_KEY) === owner;
  } catch {
    return true;
  }
}

export function markHintedThisSession(owner: string): void {
  try {
    safeSessionStorage()?.setItem(HINT_SESSION_KEY, owner);
  } catch {
    // bỏ qua
  }
}

export function clearHintedThisSession(): void {
  try {
    safeSessionStorage()?.removeItem(HINT_SESSION_KEY);
  } catch {
    // bỏ qua
  }
}

/** Gộp toàn bộ điều kiện (trừ hộp thoại, khung chat, bài đang chạy: nơi gọi kiểm). */
export function shouldScheduleHint(input: { pathname: string | null; owner: string }): boolean {
  if (!isHintPathAllowed(input.pathname)) return false;
  if (hintedThisSession(input.owner)) return false;
  const storage = safeLocalStorage();
  if (!canRemember(storage)) return false;
  let raw: string | null = null;
  try {
    raw = storage?.getItem(TOURS_STORAGE_KEY) ?? null;
  } catch {
    return false;
  }
  return hintEligible(raw, input.owner);
}
