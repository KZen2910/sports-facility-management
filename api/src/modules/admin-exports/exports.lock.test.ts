import { EventEmitter } from "node:events";
import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "../../lib/errors";
import { MAX_CONCURRENT_EXPORTS, createExportLock, takeExportLock } from "./exports.lock";

// excel-export TC-D01..D04 (unit): khoá "đang tạo file" (1 / tài khoản, trần 2 toàn hệ thống).

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (err) {
    return err instanceof AppError ? `${err.status} ${err.code}` : "khác";
  }
  return undefined;
};

describe("excel-export TC-D01: 1 file / tài khoản", () => {
  it("lần 2 cùng tài khoản → 429 EXPORT_IN_PROGRESS; tài khoản khác vào được", () => {
    const lock = createExportLock();
    lock.acquire(1);
    expect(codeOf(() => lock.acquire(1))).toBe("429 EXPORT_IN_PROGRESS");
    expect(codeOf(() => lock.acquire(2))).toBeUndefined();
  });

  it("thông báo tiếng Việt", () => {
    const lock = createExportLock();
    lock.acquire(1);
    expect(() => lock.acquire(1)).toThrowError("Đang tạo một file khác, vui lòng chờ xong");
  });
});

describe("excel-export TC-D03: trần toàn hệ thống", () => {
  it("trần mặc định là 2; người thứ 3 → 503 SERVER_BUSY; vào lại được sau khi có người nhả", () => {
    expect(MAX_CONCURRENT_EXPORTS).toBe(2);
    const lock = createExportLock();
    const r1 = lock.acquire(1);
    lock.acquire(2);
    expect(codeOf(() => lock.acquire(3))).toBe("503 SERVER_BUSY");
    r1();
    expect(codeOf(() => lock.acquire(3))).toBeUndefined();
  });

  it("tài khoản đang chạy mà vào lần nữa khi hệ thống đầy → EXPORT_IN_PROGRESS (kiểm tài khoản trước)", () => {
    const lock = createExportLock();
    lock.acquire(1);
    lock.acquire(2);
    expect(codeOf(() => lock.acquire(1))).toBe("429 EXPORT_IN_PROGRESS");
  });
});

describe("excel-export TC-D04: không có race", () => {
  it("hai acquire cùng tick: đúng một thành công", async () => {
    const lock = createExportLock();
    const results = await Promise.all(
      [1, 2].map(() => Promise.resolve().then(() => codeOf(() => lock.acquire(1)))),
    );
    expect(results.filter((r) => r === undefined)).toHaveLength(1);
    expect(results.filter((r) => r === "429 EXPORT_IN_PROGRESS")).toHaveLength(1);
  });
});

const fakeRes = () => new EventEmitter() as unknown as Response & EventEmitter;
const run = (lock: ReturnType<typeof createExportLock>, id: number, res: Response) => {
  const next = vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>;
  lock.middleware({ user: { id, role: "ADMIN" } } as unknown as Request, res, next);
  return next;
};

describe("excel-export TC-D02: khoá luôn được nhả khi response đóng", () => {
  it.each(["200", "400/404/422", "500", "client ngắt", "abort sau byte đầu"])(
    "%s → nhả đúng một lần, vào lại được; close thứ hai không nhả nhầm khoá lần sau",
    () => {
      const lock = createExportLock();
      const res = fakeRes();
      const next = run(lock, 1, res);
      expect(next).toHaveBeenCalledWith();
      expect(lock.size).toBe(1);
      res.emit("close");
      expect(lock.size).toBe(0);

      const res2 = fakeRes();
      run(lock, 1, res2);
      expect(lock.size).toBe(1);
      res.emit("close"); // close muộn của lần trước: không nhả khoá của lần sau
      expect(lock.size).toBe(1);
      res2.emit("close");
      expect(lock.size).toBe(0);
    },
  );

  it("controller đã nhận quyền sở hữu: `close` KHÔNG nhả; chỉ hàm release (finally) nhả, đúng một lần", () => {
    const lock = createExportLock();
    const res = fakeRes();
    run(lock, 1, res);
    const release = takeExportLock(res);
    res.emit("close"); // client ngắt, việc xuất còn đang chạy
    expect(lock.size).toBe(1);
    release();
    expect(lock.size).toBe(0);
    release();
    expect(lock.size).toBe(0);
  });

  it("takeExportLock với response không qua middleware → hàm rỗng", () => {
    expect(() => takeExportLock(fakeRes())()).not.toThrow();
  });

  it("socket đã đóng trước khi tới middleware khoá → không lấy khoá, không gọi next", () => {
    const lock = createExportLock();
    const res = Object.assign(fakeRes(), { destroyed: true });
    const next = run(lock, 1, res);
    expect(lock.size).toBe(0);
    expect(next).not.toHaveBeenCalled();
    const res2 = Object.assign(fakeRes(), { socket: { destroyed: true } });
    expect(run(lock, 1, res2)).not.toHaveBeenCalled();
    expect(lock.size).toBe(0);
  });

  it("bị từ chối thì chuyển lỗi cho errorHandler, không giữ khoá", () => {
    const lock = createExportLock(1);
    run(lock, 1, fakeRes());
    const next = run(lock, 2, fakeRes());
    expect(next.mock.calls[0]?.[0]).toMatchObject({ status: 503, code: "SERVER_BUSY" });
    expect(lock.size).toBe(1);
  });

  it("không có req.user → 401, không khoá", () => {
    const lock = createExportLock();
    const next = vi.fn();
    lock.middleware({} as Request, fakeRes(), next as unknown as NextFunction);
    expect(next.mock.calls[0]?.[0]).toMatchObject({ status: 401 });
    expect(lock.size).toBe(0);
  });
});
