import type { RequestHandler, Response } from "express";
import { AppError, serverBusy, unauthorized } from "./errors";

// Khoá "đang chạy một việc nặng" theo tài khoản và toàn hệ thống, lưu trong bộ nhớ của tiến trình
// (bản 1 chạy một tiến trình, giống các rate limit; nhiều tiến trình thì chuyển sang Redis –
// ADR-0019, ADR-0020). Dùng cho xuất Excel (excel-export 2.2, BR-08) và đọc file nhập Excel
// (excel-import 3.1, TL-8):
//   - mỗi tài khoản tối đa `perUser` việc đang chạy → AppError(status, code, message);
//   - toàn hệ thống tối đa `global` việc → 503 SERVER_BUSY, để dành kết nối / bộ nhớ cho đặt sân.
// Kiểm khoá của tài khoản TRƯỚC trần hệ thống. Kiểm và `add` nằm cùng một tick (không `await` xen
// giữa) nên hai request cùng lúc không cùng lọt qua.
//
// VÒNG ĐỜI: khoá phải sống đến khi việc THẬT SỰ kết thúc (transaction đã trả kết nối, bộ đọc đã dừng),
// không chỉ đến khi response đóng – nếu không, client ngắt sớm sẽ nhả khoá trong lúc việc còn chạy và
// trần toàn hệ thống không còn bảo vệ tài nguyên.
//   - Middleware lấy khoá rồi nghe `close` của response; `close` chỉ nhả khi CHƯA có ai nhận quyền
//     sở hữu (request bị chặn trước controller: 400 validate, lỗi đọc body... vẫn được nhả).
//   - Controller gọi takeInFlightLock(res) ngay đầu: từ đó nó nhả trong `finally` sau khi việc đã
//     settle.
//   - Nếu socket đã đóng trước khi tới đây (sau `await` của requireAuth / limiter) thì không lấy khoá.

export type InFlightLockOptions = {
  perUser: number;
  global: number;
  // Lỗi khi tài khoản đã đủ `perUser` việc đang chạy
  status: number;
  code: string;
  message: string;
};

export type InFlightLock = {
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
export const takeInFlightLock = (res: Response): (() => void) => {
  const hold = holds.get(res);
  if (!hold) return noop;
  hold.owned = true;
  return hold.release;
};

// Kết nối đã đóng / bị phá: không còn ai nhận phản hồi. Kiểm bằng thuộc tính vì sự kiện `close` có thể
// đã phát TRƯỚC khi ta kịp nghe (request chờ lâu ở middleware async phía trên).
export const isResponseClosed = (res: Response): boolean =>
  res.destroyed || res.socket === null || res.socket?.destroyed === true;

export const createInFlightLock = ({
  perUser,
  global: max,
  status,
  code,
  message,
}: InFlightLockOptions): InFlightLock => {
  const perUserCount = new Map<number, number>();
  let total = 0;

  const acquire = (userId: number): (() => void) => {
    if ((perUserCount.get(userId) ?? 0) >= perUser) throw new AppError(status, code, message);
    if (total >= max) throw serverBusy();
    perUserCount.set(userId, (perUserCount.get(userId) ?? 0) + 1);
    total++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      total--;
      const left = (perUserCount.get(userId) ?? 1) - 1;
      if (left <= 0) perUserCount.delete(userId);
      else perUserCount.set(userId, left);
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
      return total;
    },
    reset: () => {
      perUserCount.clear();
      total = 0;
    },
  };
};
