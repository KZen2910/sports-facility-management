import { PassThrough } from "node:stream";
import type { NextFunction, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAIN_MS, drainThenFail } from "./imports.routes";

// excel-import TC-J24 (unit): drainThenFail không để lại timer / listener, chỉ chạy cho request đã
// đăng nhập, và gọi next đúng một lần.

afterEach(() => vi.useRealTimers());

const fakeReq = (user: boolean) => {
  const req = new PassThrough() as PassThrough & { user?: { id: number } };
  if (user) req.user = { id: 1 };
  return req;
};
const run = (req: PassThrough) => {
  const next = vi.fn();
  drainThenFail(new Error("boom"), req as unknown as Request, {} as Response, next as NextFunction);
  return next;
};
const listeners = (req: PassThrough) => ["end", "close", "error"].map((e) => req.listenerCount(e));

describe("excel-import TC-J24: drainThenFail", () => {
  it("body kết thúc sớm → next một lần, hết timer và listener", () => {
    vi.useFakeTimers();
    const req = fakeReq(true);
    const before = listeners(req);
    const next = run(req);
    expect(next).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    req.end("abc");
    req.resume();
    return new Promise<void>((resolve) =>
      req.once("end", () => {
        expect(next).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        expect(listeners(req)).toEqual(before);
        vi.advanceTimersByTime(DRAIN_MS * 2);
        expect(next).toHaveBeenCalledTimes(1);
        resolve();
      }),
    );
  });

  it("body không bao giờ xong → hết DRAIN_MS thì next đúng một lần, hết timer và listener", () => {
    vi.useFakeTimers();
    const req = fakeReq(true);
    const before = listeners(req);
    const next = run(req);
    vi.advanceTimersByTime(DRAIN_MS - 1);
    expect(next).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(next).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(listeners(req)).toEqual(before);
    req.destroy();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("kết nối bị ngắt giữa chừng → next ngay, một lần", () => {
    vi.useFakeTimers();
    const req = fakeReq(true);
    const next = run(req);
    req.destroy();
    return new Promise<void>((resolve) =>
      req.once("close", () => {
        expect(next).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        resolve();
      }),
    );
  });

  it("request chưa đăng nhập (401) → next ngay, không đặt timer, không rút body", () => {
    vi.useFakeTimers();
    const req = fakeReq(false);
    const next = run(req);
    expect(next).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(listeners(req)).toEqual([0, 0, 0]);
  });
});
