// Hẹn giờ cho email gửi trễ (design admin-calendar-dnd 2.7, `notifyAfter`). Chỉ là "nhắc kiểm tra":
// quyết định gửi hay bỏ đọc từ DB lúc hẹn giờ chạy (email.load.ts), không từ bộ nhớ này.
// - Timer gọi unref(): không giữ tiến trình Node sống chỉ vì còn email chờ.
// - Gộp theo `key` (vd. một đơn): hẹn mới cùng key HUỶ hẹn cũ. An toàn vì loader đọc DB và gom mọi
//   dòng lịch sử chưa xử lý (`notified_at`), nên hẹn của lần dời sau thay được hẹn của lần dời trước.
// - Giới hạn: tối đa MAX_DELAYED hẹn giờ cho cả tiến trình và MAX_DELAYED_PER_OWNER cho mỗi Quản lý
//   (một tài khoản không làm đầy hàng đợi của người khác). Đầy → nơi gọi log warn.

export const MAX_DELAYED = 500;
export const MAX_DELAYED_PER_OWNER = 60;

export type ScheduleResult = "scheduled" | "queue_full" | "owner_limit";

type Entry = { handle: ReturnType<typeof setTimeout>; owner: number | null };

const entries = new Map<string, Entry>();
const perOwner = new Map<number, number>();
let anonymous = 0;

export const delayedCount = (): number => entries.size;

const release = (key: string): void => {
  const entry = entries.get(key);
  if (!entry) return;
  clearTimeout(entry.handle);
  entries.delete(key);
  if (entry.owner === null) return;
  const left = (perOwner.get(entry.owner) ?? 1) - 1;
  if (left <= 0) perOwner.delete(entry.owner);
  else perOwner.set(entry.owner, left);
};

// Không ném lỗi. Hẹn cùng `key` thay hẹn cũ (không tính thêm vào hạn mức).
export const scheduleDelayed = (
  run: () => void,
  delayMs: number,
  opts: { key?: string; owner?: number } = {},
): ScheduleResult => {
  const key = opts.key ?? `anon:${++anonymous}`;
  const owner = opts.owner ?? null;
  release(key); // thay hẹn cũ trước khi đếm hạn mức
  if (entries.size >= MAX_DELAYED) return "queue_full";
  if (owner !== null && (perOwner.get(owner) ?? 0) >= MAX_DELAYED_PER_OWNER) return "owner_limit";
  const handle = setTimeout(() => {
    release(key);
    run();
  }, delayMs);
  handle.unref();
  entries.set(key, { handle, owner });
  if (owner !== null) perOwner.set(owner, (perOwner.get(owner) ?? 0) + 1);
  return "scheduled";
};

// Chỉ test: bỏ mọi hẹn giờ chưa chạy
export const clearDelayed = (): void => {
  for (const entry of entries.values()) clearTimeout(entry.handle);
  entries.clear();
  perOwner.clear();
};
