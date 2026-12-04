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

  // Lần `now()` bị dời vì đang chặn 429. Tách khỏi `timer` để KHÔNG tính vào cửa sổ gộp: lần này không
  // phải do sự kiện, nên sự kiện đến sau vẫn chạy sau 0–1 giây thay vì chờ thêm 10 giây.
  let deferred: ReturnType<typeof setTimeout> | null = null;
  const armDeferred = () => {
    if (deferred !== null) clearTimeout(deferred);
    deferred = setTimeout(
      () => {
        deferred = null;
        if (!disposed) run();
      },
      Math.max(0, blockedUntil - Date.now()) + random() * jitterMs,
    );
  };
  const cancelAll = () => {
    cancel();
    if (deferred !== null) clearTimeout(deferred);
    deferred = null;
  };

  return {
    /** Có sự kiện đổi: chạy sau 0–1 giây, hoặc gộp về cuối cửa sổ nếu vừa chạy. */
    trigger,
    /**
     * Làm mới ngay, không tính vào cửa sổ gộp. Lần làm mới này đã gồm mọi thay đổi đang chờ gộp nên huỷ
     * lần hẹn đó. Đang bị chặn 429 thì dời tới hết chặn.
     */
    now() {
      if (disposed) return;
      if (blockedUntil > Date.now()) {
        // Nếu đã có lần gộp hẹn tới hết chặn thì lần đó đủ, không hẹn thêm
        if (timer === null) armDeferred();
        return;
      }
      cancelAll();
      run();
    },
    block(ms: number) {
      blockedUntil = Math.max(blockedUntil, Date.now() + ms);
      // Lần đã hẹn sớm hơn mức chặn thì dời
      if (timer !== null) {
        cancel();
        trigger();
      }
      if (deferred !== null) armDeferred();
    },
    /** Đổi ngày: bỏ lần đã hẹn của ngày cũ. Giữ mức chặn 429 (là của IP, không phải của ngày). */
    reset() {
      cancelAll();
      lastRunAt = Number.NEGATIVE_INFINITY;
    },
    dispose() {
      disposed = true;
      cancelAll();
    },
  };
}

export type RefetchGate = ReturnType<typeof createRefetchGate>;
