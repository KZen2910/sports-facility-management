import { EventEmitter } from "node:events";
import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "../../lib/errors";
import { createImportLock, takeImportLock } from "./imports.lock";

// excel-import TC-E09 (unit): khoá đọc file, 1 / tài khoản, trần 2 toàn hệ thống, luôn được nhả.

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (err) {
    return err instanceof AppError ? `${err.status} ${err.code}` : "khác";
  }
  return undefined;
};
const fakeRes = () => new EventEmitter() as unknown as Response & EventEmitter;
const run = (lock: ReturnType<typeof createImportLock>, id: number, res: Response) => {
  const next = vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>;
  lock.middleware({ user: { id, role: "ADMIN" } } as unknown as Request, res, next);
  return next;
};

describe("excel-import TC-E09: khoá đọc", () => {
  it("cùng tài khoản lần 2 → 429 IMPORT_IN_PROGRESS với đúng câu", () => {
    const lock = createImportLock();
    lock.acquire(1);
    expect(codeOf(() => lock.acquire(1))).toBe("429 IMPORT_IN_PROGRESS");
    expect(() => lock.acquire(1)).toThrowError("Đang đọc một file khác, vui lòng chờ");
  });

  it("tài khoản thứ 3 → 503 SERVER_BUSY; tài khoản đang chạy vào lại khi đầy → IMPORT_IN_PROGRESS", () => {
    const lock = createImportLock();
    const r1 = lock.acquire(1);
    lock.acquire(2);
    expect(codeOf(() => lock.acquire(3))).toBe("503 SERVER_BUSY");
    expect(codeOf(() => lock.acquire(1))).toBe("429 IMPORT_IN_PROGRESS");
    r1();
    expect(codeOf(() => lock.acquire(3))).toBeUndefined();
  });

  it.each(["200", "4xx", "500", "client ngắt trước khi tới khoá"])("%s → nhả đúng một lần", () => {
    const lock = createImportLock();
    const res = fakeRes();
    run(lock, 1, res);
    expect(lock.size).toBe(1);
    res.emit("close");
    expect(lock.size).toBe(0);
  });

  it("controller nhận quyền sở hữu: close KHÔNG nhả; chỉ release (finally) nhả", () => {
    const lock = createImportLock();
    const res = fakeRes();
    run(lock, 1, res);
    const release = takeImportLock(res);
    res.emit("close");
    expect(lock.size).toBe(1);
    release();
    release();
    expect(lock.size).toBe(0);
  });

  it("socket đã đóng trước middleware → không lấy khoá", () => {
    const lock = createImportLock();
    const res = Object.assign(fakeRes(), { destroyed: true });
    const next = run(lock, 1, res);
    expect(lock.size).toBe(0);
    expect(next).not.toHaveBeenCalled();
  });
});
