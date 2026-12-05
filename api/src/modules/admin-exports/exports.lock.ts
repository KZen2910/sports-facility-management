import type { RequestHandler, Response } from "express";
import { AppError, serverBusy, unauthorized } from "../../lib/errors";
import { EXPORT_MESSAGES } from "./exports.schema";

// Khoá "đang tạo file" (design excel-export 2.2, BR-08, TL-3), lưu trong bộ nhớ của tiến trình (bản 1
// chạy một tiến trình, giống các rate limit; nhiều tiến trình thì chuyển sang Redis – ADR-0019):
//   - mỗi tài khoản tối đa 1 file đang tạo → 429 EXPORT_IN_PROGRESS;
//   - toàn hệ thống tối đa MAX_CONCURRENT_EXPORTS file → 503 SERVER_BUSY, để dành kết nối cho đặt sân
//     (pool chỉ có 10 kết nối, mỗi file giữ 1 kết nối tới 60 giây).
// Kiểm khoá của tài khoản TRƯỚC trần hệ thống. Kiểm và `add` nằm cùng một tick (không `await` xen
// giữa) nên hai request cùng lúc không cùng lọt qua.
//
// VÒNG ĐỜI: khoá phải sống đến khi việc xuất THẬT SỰ kết thúc (transaction đã trả kết nối), không
// chỉ đến khi response đóng – nếu không, client ngắt sớm sẽ nhả khoá trong lúc truy vấn còn chạy và
// trần 2 không còn bảo vệ pool.
//   - Middleware lấy khoá rồi nghe `close` của response; `close` chỉ nhả khi CHƯA có ai nhận quyền
//     sở hữu (request bị chặn trước controller: 400 validate, lỗi... vẫn được nhả).
//   - Controller gọi takeExportLock(res) ngay đầu: từ đó nó nhả trong `finally` sau khi việc xuất
//     đã settle.
//   - Nếu socket đã đóng trước khi tới đây (sau `await` của requireAuth / limiter) thì không lấy khoá.

export const MAX_CONCURRENT_EXPORTS = 2;

export const exportInProgress = () =>
  new AppError(429, "EXPORT_IN_PROGRESS", EXPORT_MESSAGES.inProgress);

export type ExportLock = {
  // Lấy khoá; trả hàm nhả (nhả nhiều lần chỉ có tác dụng một lần)
  acquire(userId: number): () => void;
  // Gắn vào route: lấy khoá; nhả khi response đóng, trừ khi controller đã nhận quyền sở hữu
  middleware: RequestHandler;
  readonly size: number;
  reset(): void;
};

type Hold = { release: () => void; owned: boolean };
const holds = new WeakMap<object, Hold>();

const noop = () => {};

// Controller nhận quyền sở hữu khoá của response này: từ đây nó phải gọi hàm trả về (trong finally).
// Không có khoá (handler dựng riêng, không qua middleware) → hàm rỗng.
export const takeExportLock = (res: Response): (() => void) => {
  const hold = holds.get(res);
  if (!hold) return noop;
  hold.owned = true;
  return hold.release;
};

// Kết nối đã đóng / bị phá: không còn ai nhận phản hồi. Kiểm bằng thuộc tính vì sự kiện `close` có thể
// đã phát TRƯỚC khi ta kịp nghe (request chờ lâu ở middleware async phía trên).
export const isResponseClosed = (res: Response): boolean =>
  res.destroyed || res.socket === null || res.socket?.destroyed === true;

export const createExportLock = (max: number = MAX_CONCURRENT_EXPORTS): ExportLock => {
  const active = new Set<number>();

  const acquire = (userId: number): (() => void) => {
    if (active.has(userId)) throw exportInProgress();
    if (active.size >= max) throw serverBusy();
    active.add(userId);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active.delete(userId);
    };
  };

  const middleware: RequestHandler = (req, res, next) => {
    if (!req.user) return next(unauthorized());
    // Client đã đi: không lấy khoá, không chạy tiếp (không còn ai nhận phản hồi)
    if (isResponseClosed(res)) return;
    try {
      const hold: Hold = { release: acquire(req.user.id), owned: false };
      holds.set(res, hold);
      res.once("close", () => {
        if (!hold.owned) hold.release();
      });
      next();
    } catch (err) {
      next(err);
    }
  };

  return {
    acquire,
    middleware,
    get size() {
      return active.size;
    },
    reset: () => active.clear(),
  };
};

export const exportLock = createExportLock();
