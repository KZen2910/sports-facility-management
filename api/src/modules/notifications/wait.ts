// Hẹn giờ cho việc gửi email (timeout 10 giây, chờ thử lại 30 giây / 2 phút) – design email 3.
//
// - Timer gọi unref(): không giữ tiến trình Node / test sống chỉ vì còn email chờ thử lại (ADR-0014).
// - Mọi timer đang chờ được ghi vào `armed` để drain() (chỉ dùng trong test) "đánh thức" sớm khi mọi
//   việc còn lại đều chỉ đang chờ giờ – test không phải chờ thật 2,5 phút. Code chạy thật không gọi
//   wakeAll().
// - Mọi lần đổi trạng thái (bắt đầu chờ, hết chờ) báo cho `onChange` để drain() biết có tiến triển.

const armed = new Set<() => void>();
let listeners: Array<() => void> = [];

// Báo cho mọi người đang chờ "có thay đổi"
export const signalChange = (): void => {
  const current = listeners;
  listeners = [];
  for (const listener of current) listener();
};

// Promise xong ở lần thay đổi kế tiếp
export const nextChange = (): Promise<void> =>
  new Promise<void>((resolve) => {
    listeners.push(resolve);
  });

export const armedCount = (): number => armed.size;

// Hết giờ ngay mọi timer đang chờ (chỉ test, qua drain)
export const wakeAll = (): void => {
  for (const wake of [...armed]) wake();
};

export type Wait = { promise: Promise<void>; cancel: () => void };

export const wait = (ms: number): Wait => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  const finish = () => {
    if (!armed.delete(finish)) return; // đã xong / đã huỷ
    clearTimeout(handle);
    resolve();
    signalChange();
  };
  const handle = setTimeout(finish, ms);
  handle.unref();
  armed.add(finish);
  signalChange();
  return {
    promise,
    // Huỷ timer (việc gửi đã xong trước khi hết giờ): promise không bao giờ xong, không ai chờ nó
    cancel: () => {
      if (armed.delete(finish)) clearTimeout(handle);
    },
  };
};

// Chỉ test (resetNotificationsForTest): bỏ mọi timer, không đánh thức
export const resetWaitsForTest = (): void => {
  for (const wake of [...armed]) {
    armed.delete(wake);
  }
  signalChange();
};
