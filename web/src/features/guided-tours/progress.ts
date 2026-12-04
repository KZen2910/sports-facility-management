import { getTour, type Tour } from "./config";
import {
  MAX_HINTS,
  TOURS_STORAGE_KEY,
  TOURS_STORAGE_VERSION,
  canRemember,
  safeLocalStorage,
} from "./hint-policy";

// Tiến độ bài hướng dẫn trong localStorage (Q1, BR-05, design 4.9). Không lưu dữ liệu cá nhân: chỉ mã
// bài, mã bước, số đếm. Kiểm dạng bằng tay (như chat-widget/history.ts), mọi truy cập có try/catch.
// Dữ liệu hỏng coi như chưa có và bị ghi đè ở lần lưu kế tiếp.

export const MAX_OWNERS = 5;

export type StoredTour = { s: "doing" | "done"; step?: string; ver: number };
export type OwnerData = {
  t: Record<string, StoredTour>;
  hints: number;
  noHint: boolean;
  at: number;
};
export type ProgressStore = { v: 1; owners: Record<string, OwnerData> };

/** Chủ của tiến độ: "u:<id>" hoặc "guest" (không lưu email / tên). */
export type TourOwner = "guest" | `u:${number}`;
export const tourOwner = (userId: number | null | undefined): TourOwner =>
  typeof userId === "number" ? `u:${userId}` : "guest";

export type TourStatus =
  | { kind: "new" }
  | { kind: "doing"; stepId: string; stepNumber: number; total: number }
  | { kind: "done" };

const emptyOwner = (): OwnerData => ({ t: {}, hints: 0, noHint: false, at: 0 });
const emptyStore = (): ProgressStore => ({ v: TOURS_STORAGE_VERSION, owners: {} });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseOwner(value: unknown): OwnerData | null {
  if (!isRecord(value) || !isRecord(value.t)) return null;
  const t: Record<string, StoredTour> = {};
  for (const [tourId, raw] of Object.entries(value.t)) {
    const tour = getTour(tourId);
    if (!tour || !isRecord(raw)) continue;
    const s = raw.s;
    if ((s !== "doing" && s !== "done") || typeof raw.ver !== "number") continue;
    if (s === "doing") {
      const step = raw.step;
      // Bước không còn trong bài → bỏ phần đó
      if (typeof step !== "string" || !tour.steps.some((candidate) => candidate.id === step))
        continue;
      t[tourId] = { s, step, ver: raw.ver };
    } else {
      t[tourId] = { s, ver: raw.ver };
    }
  }
  return {
    t,
    hints: typeof value.hints === "number" && value.hints >= 0 ? Math.floor(value.hints) : 0,
    noHint: value.noHint === true,
    at: typeof value.at === "number" ? value.at : 0,
  };
}

/** Đọc toàn bộ kho; JSON hỏng / sai `v` → kho rỗng. */
export function readStore(storage: Storage | null = safeLocalStorage()): ProgressStore {
  try {
    const raw = storage?.getItem(TOURS_STORAGE_KEY);
    if (!raw) return emptyStore();
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.v !== TOURS_STORAGE_VERSION || !isRecord(data.owners)) {
      return emptyStore();
    }
    const owners: Record<string, OwnerData> = {};
    for (const [key, value] of Object.entries(data.owners)) {
      const owner = parseOwner(value);
      if (owner) owners[key] = owner;
    }
    return { v: TOURS_STORAGE_VERSION, owners };
  } catch {
    return emptyStore();
  }
}

export const readOwner = (owner: string, storage: Storage | null = safeLocalStorage()): OwnerData =>
  readStore(storage).owners[owner] ?? emptyOwner();

/** Trạng thái hiển thị: `ver` khác phiên bản bài → "Đang dở" về "Chưa xem", "Đã xem" giữ (BR-06). */
export function statusOf(data: OwnerData, tour: Tour): TourStatus {
  const entry = data.t[tour.id];
  if (!entry) return { kind: "new" };
  if (entry.s === "done") return { kind: "done" };
  if (entry.ver !== tour.version || !entry.step) return { kind: "new" };
  const index = tour.steps.findIndex((step) => step.id === entry.step);
  if (index < 0) return { kind: "new" };
  return { kind: "doing", stepId: entry.step, stepNumber: index + 1, total: tour.steps.length };
}

/** Ghi kho, giữ tối đa MAX_OWNERS chủ (bỏ chủ có `at` cũ nhất). Trả false khi không ghi được. */
function writeStore(store: ProgressStore, owner: string, storage: Storage | null): boolean {
  if (!storage) return false;
  const keys = Object.keys(store.owners);
  if (keys.length > MAX_OWNERS) {
    const oldest = keys
      .filter((key) => key !== owner)
      .sort((a, b) => store.owners[a].at - store.owners[b].at);
    for (const key of oldest.slice(0, keys.length - MAX_OWNERS)) delete store.owners[key];
  }
  try {
    storage.setItem(TOURS_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function update(
  owner: string,
  change: (data: OwnerData) => void,
  storage: Storage | null = safeLocalStorage(),
): boolean {
  if (!canRemember(storage)) return false;
  const store = readStore(storage);
  const data = store.owners[owner] ?? emptyOwner();
  change(data);
  data.at = Date.now();
  store.owners[owner] = data;
  return writeStore(store, owner, storage);
}

export const saveDoing = (
  owner: string,
  tour: Tour,
  stepId: string,
  storage?: Storage | null,
): boolean =>
  update(
    owner,
    (data) => {
      data.t[tour.id] = { s: "doing", step: stepId, ver: tour.version };
    },
    storage,
  );

export const saveDone = (owner: string, tour: Tour, storage?: Storage | null): boolean =>
  update(
    owner,
    (data) => {
      data.t[tour.id] = { s: "done", ver: tour.version };
    },
    storage,
  );

/** Đếm một lần gợi ý đã hiện (tối đa MAX_HINTS). */
export const countHint = (owner: string, storage?: Storage | null): boolean =>
  update(
    owner,
    (data) => {
      data.hints = Math.min(MAX_HINTS, data.hints + 1);
    },
    storage,
  );

/** "Không hiện lại": không bao giờ tự gợi ý nữa. */
export const setNoHint = (owner: string, storage?: Storage | null): boolean =>
  update(
    owner,
    (data) => {
      data.noHint = true;
    },
    storage,
  );
