// Hẹn giờ cho email gửi trễ (design admin-calendar-dnd 2.7, `notifyAfter`). Chỉ là "nhắc kiểm tra":
// quyết định gửi hay bỏ đọc từ DB lúc hẹn giờ chạy (email.load.ts), không từ bộ nhớ này.
// - Timer gọi unref(): không giữ tiến trình Node sống chỉ vì còn email chờ.
// - Tối đa MAX_DELAYED hẹn giờ đang chờ; đầy → nơi gọi log `skipped reason=queue_full`.

export const MAX_DELAYED = 500;

const timers = new Set<ReturnType<typeof setTimeout>>();

export const delayedCount = (): number => timers.size;

// true: đã hẹn; false: đầy. Không ném lỗi.
export const scheduleDelayed = (run: () => void, delayMs: number): boolean => {
  if (timers.size >= MAX_DELAYED) return false;
  const handle = setTimeout(() => {
    timers.delete(handle);
    run();
  }, delayMs);
  handle.unref();
  timers.add(handle);
  return true;
};

// Chỉ test: bỏ mọi hẹn giờ chưa chạy
export const clearDelayed = (): void => {
  for (const handle of timers) clearTimeout(handle);
  timers.clear();
};
