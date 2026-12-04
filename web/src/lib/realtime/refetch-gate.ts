// Bộ gộp làm mới lưới (design realtime-slots 4.2, BR-05). Hàm thuần theo thời gian, không biết React.
//
// - Sự kiện đầu chạy sau 0..REFRESH_JITTER_MS (lệch ngẫu nhiên giữa các tab, không dồn cùng lúc).
// - Trong `windowMs` (10 giây) kể từ lần chạy trước, mọi sự kiện gộp thành MỘT lần ở cuối cửa sổ (cộng
//   jitter); không bỏ lần cuối. Nên tối đa 1 lần / 10 giây mỗi tab.
// - `now()` là làm mới KHÔNG tính vào cửa sổ (do `ready`, quay lại tab, nhịp 60 giây): nếu tính, sự kiện
//   ngay sau xoay luồng bị trễ 10 giây. Vẫn tôn trọng `block` (429).
// - `block(ms)`: API lưới báo 429 → mọi lần chạy sau (kể cả do sự kiện) không sớm hơn `ms` kể từ lúc này.

/** Jitter 0–1 giây của mỗi lần làm mới (chủ dự án có thể nới lên 2000 nếu máy chủ cần dàn rộng hơn). */
export const REFRESH_JITTER_MS = 1000;
export const REFRESH_WINDOW_MS = 10_000;
export const RATE_LIMIT_BLOCK_MS = 60_000;

export type RefetchGateOptions = {
  run: () => void;
  windowMs?: number;
  jitterMs?: number;
  random?: () => number;
};

export function createRefetchGate({
  run,
  windowMs = REFRESH_WINDOW_MS,
  jitterMs = REFRESH_JITTER_MS,
  random = Math.random,
}: RefetchGateOptions) {
  let lastRunAt = Number.NEGATIVE_INFINITY;
  let blockedUntil = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const fire = () => {
    timer = null;
    if (disposed) return;
    lastRunAt = Date.now();
    run();
  };

  const trigger = () => {
    if (disposed || timer !== null) return;
    const now = Date.now();
    const earliest = Math.max(now, lastRunAt + windowMs, blockedUntil);
    timer = setTimeout(fire, earliest - now + random() * jitterMs);
  };

  return {
    /** Có sự kiện đổi: chạy sau 0–1 giây, hoặc gộp về cuối cửa sổ nếu vừa chạy. */
    trigger,
    /** Làm mới ngay, không tính vào cửa sổ gộp (trừ khi đang bị chặn 429: dời tới hết chặn). */
    now() {
      if (disposed) return;
      const wait = blockedUntil - Date.now();
      if (wait > 0) {
        if (timer === null) timer = setTimeout(fire, wait + random() * jitterMs);
        return;
      }
      run();
    },
    block(ms: number) {
      blockedUntil = Math.max(blockedUntil, Date.now() + ms);
      // Lần đã hẹn sớm hơn mức chặn thì dời
      if (timer !== null) {
        cancel();
        trigger();
      }
    },
    /** Đổi ngày: bỏ lần đã hẹn của ngày cũ. Giữ mức chặn 429 (là của IP, không phải của ngày). */
    reset() {
      cancel();
      lastRunAt = Number.NEGATIVE_INFINITY;
    },
    dispose() {
      disposed = true;
      cancel();
    },
  };
}

export type RefetchGate = ReturnType<typeof createRefetchGate>;
