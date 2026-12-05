import type { RequestHandler } from "express";
import { AppError, serverBusy, unauthorized } from "../../lib/errors";
import { EXPORT_MESSAGES } from "./exports.schema";

// Khoá "đang tạo file" (design excel-export 2.2, BR-08, TL-3), lưu trong bộ nhớ của tiến trình (bản 1
// chạy một tiến trình, giống các rate limit; nhiều tiến trình thì chuyển sang Redis – ADR-0019):
//   - mỗi tài khoản tối đa 1 file đang tạo → 429 EXPORT_IN_PROGRESS;
//   - toàn hệ thống tối đa MAX_CONCURRENT_EXPORTS file → 503 SERVER_BUSY, để dành kết nối cho đặt sân
//     (pool chỉ có 10 kết nối, mỗi file giữ 1 kết nối tới 60 giây).
// Kiểm khoá của tài khoản TRƯỚC trần hệ thống. Kiểm và `add` nằm cùng một tick (không `await` xen
// giữa) nên hai request cùng lúc không cùng lọt qua.

export const MAX_CONCURRENT_EXPORTS = 2;

export const exportInProgress = () =>
  new AppError(429, "EXPORT_IN_PROGRESS", EXPORT_MESSAGES.inProgress);

export type ExportLock = {
  // Lấy khoá; trả hàm nhả (nhả nhiều lần chỉ có tác dụng một lần)
  acquire(userId: number): () => void;
  // Gắn vào route: lấy khoá, nhả khi response đóng (200, 4xx, lỗi, client ngắt – sự kiện `close`)
  middleware: RequestHandler;
  readonly size: number;
  reset(): void;
};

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
    try {
      const release = acquire(req.user.id);
      // `close` luôn chạy khi response kết thúc hoặc kết nối đứt → khoá không bao giờ kẹt
      res.once("close", release);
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
