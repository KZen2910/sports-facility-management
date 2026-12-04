import {
  MAX_HINTS,
  TOURS_STORAGE_KEY,
  TOURS_STORAGE_VERSION,
  canRemember,
  safeLocalStorage,
} from "./hint-policy";

// Ghi số lần gợi ý / cờ "Không hiện lại" trực tiếp trên JSON thô của `sfc-tours:v1` (không qua
// progress.ts và config.ts) để chunk gợi ý lần đầu không kéo cả cấu hình bài. Giữ nguyên phần tiến độ
// của các bài; dữ liệu hỏng thì ghi đè bằng kho mới (BR-05). Không bao giờ ném lỗi.

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Không cắt về MAX_OWNERS như progress.ts (không import progress để khỏi kéo config): kho có thể tạm vượt 5
// chủ cho tới lần progress.ts ghi kế tiếp.
function patchOwner(owner: string, change: (entry: Json) => void): boolean {
  const storage = safeLocalStorage();
  if (!canRemember(storage)) return false;
  let store: Json = { v: TOURS_STORAGE_VERSION, owners: {} };
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(TOURS_STORAGE_KEY) ?? "null");
    if (isRecord(parsed) && parsed.v === TOURS_STORAGE_VERSION && isRecord(parsed.owners)) {
      store = parsed;
    }
  } catch {
    // dữ liệu hỏng: bắt đầu lại
  }
  const owners = store.owners as Json;
  const existing = owners[owner];
  const entry: Json = isRecord(existing) ? { ...existing } : { t: {}, hints: 0, noHint: false };
  if (!isRecord(entry.t)) entry.t = {};
  change(entry);
  entry.at = Date.now();
  owners[owner] = entry;
  try {
    storage?.setItem(TOURS_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/** Đếm một lần gợi ý đã hiện (tối đa MAX_HINTS). */
export const countHint = (owner: string): boolean =>
  patchOwner(owner, (entry) => {
    const hints = typeof entry.hints === "number" && entry.hints >= 0 ? Math.floor(entry.hints) : 0;
    entry.hints = Math.min(MAX_HINTS, hints + 1);
  });

/** "Không hiện lại": không bao giờ tự gợi ý nữa. */
export const setNoHint = (owner: string): boolean =>
  patchOwner(owner, (entry) => {
    entry.noHint = true;
  });
