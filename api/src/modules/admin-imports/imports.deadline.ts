// Hạn 10 giây của xem trước tính từ lúc request LẤY được khoá đọc (middleware `startDeadline` ở
// imports.routes.ts), không phải từ lúc controller chạy: thời gian chờ body tải lên cũng nằm trong hạn.
// Controller chỉ còn phần hạn còn lại cho việc đọc file và truy vấn.

const startedAt = new WeakMap<object, number>();

export const markDeadlineStart = (req: object): void => {
  startedAt.set(req, performance.now());
};

// Hạn còn lại (ms, ≥ 0); request chưa qua middleware (test dựng handler riêng) → đủ `timeoutMs`
export const remainingMs = (req: object, timeoutMs: number): number => {
  const began = startedAt.get(req);
  if (began === undefined) return timeoutMs;
  return Math.max(0, timeoutMs - (performance.now() - began));
};
