import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../generated/prisma/client";
import { AppError, unprocessable } from "./errors";
import { isDeadlock, isLockWaitTimeout, isTransactionTimeout } from "./prismaErrors";
import { getDeadlockRetryCount, resetDeadlockRetryCount, withDeadlockRetry } from "./transaction";
import { logger } from "./logger";

// BE-3b (design 2.12): isDeadlock + withDeadlockRetry. Lỗi thật lấy từ deadlock dựng tay nằm ở
// deadlock.int.test.ts; ở đây dùng đúng hình dạng lỗi đó (Prisma 7 + adapter MariaDB).

const known = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("lỗi giả", { code, clientVersion: "7.0.0", meta });

const adapterMeta = (cause: Record<string, unknown>) => ({
  driverAdapterError: { name: "DriverAdapterError", cause },
});

// Dạng lỗi Prisma 7 trả khi MySQL báo 1213
const deadlockError = () =>
  known("P2034", adapterMeta({ originalCode: "1213", kind: "TransactionWriteConflict" }));
// 1205 Lock wait timeout: adapter trả kind "mysql" (không phải deadlock)
const lockTimeoutError = () =>
  known(
    "P2010",
    adapterMeta({ originalCode: "1205", kind: "mysql", code: 1205, message: "Lock wait timeout" }),
  );

describe("isDeadlock", () => {
  it("P2034 → true", () => {
    expect(isDeadlock(known("P2034"))).toBe(true);
    expect(isDeadlock(deadlockError())).toBe(true);
  });

  it("mã gốc 1213 trong lỗi của driver adapter (kể cả bọc trong P2010) → true", () => {
    expect(isDeadlock(known("P2010", adapterMeta({ originalCode: "1213", kind: "mysql" })))).toBe(
      true,
    );
    expect(isDeadlock(known("P2010", { code: "1213", message: "Deadlock found" }))).toBe(true);
  });

  it("lỗi driver thô (errno 1213 / ER_LOCK_DEADLOCK), kể cả nằm trong cause → true", () => {
    expect(isDeadlock({ errno: 1213, sqlState: "40001" })).toBe(true);
    expect(isDeadlock(new Error("bọc", { cause: { code: "ER_LOCK_DEADLOCK" } }))).toBe(true);
  });

  it("1205, P2002, AppError, lỗi thường, giá trị lạ → false", () => {
    expect(isDeadlock(lockTimeoutError())).toBe(false);
    expect(isDeadlock({ errno: 1205, code: "ER_LOCK_WAIT_TIMEOUT" })).toBe(false);
    expect(isDeadlock(known("P2002"))).toBe(false);
    expect(isDeadlock(unprocessable("X", "y"))).toBe(false);
    expect(isDeadlock(new Error("khác"))).toBe(false);
    expect(isDeadlock(undefined)).toBe(false);
    expect(isDeadlock("1213")).toBe(false);
  });

  it("chuỗi cause vòng tròn không làm treo", () => {
    const a: Record<string, unknown> = {};
    a["cause"] = a;
    expect(isDeadlock(a)).toBe(false);
  });
});

describe("isLockWaitTimeout / isTransactionTimeout (→ 503 SERVER_BUSY)", () => {
  it("1205 trong lỗi driver adapter, errno / ER_LOCK_WAIT_TIMEOUT của driver thô → true", () => {
    expect(isLockWaitTimeout(lockTimeoutError())).toBe(true);
    expect(isLockWaitTimeout({ errno: 1205, code: "ER_LOCK_WAIT_TIMEOUT" })).toBe(true);
    expect(isLockWaitTimeout(new Error("bọc", { cause: { errno: 1205 } }))).toBe(true);
  });

  it("deadlock, P2028, lỗi khác → isLockWaitTimeout = false", () => {
    expect(isLockWaitTimeout(deadlockError())).toBe(false);
    expect(isLockWaitTimeout(known("P2028"))).toBe(false);
    expect(isLockWaitTimeout(new Error("1205"))).toBe(false);
    expect(isLockWaitTimeout(undefined)).toBe(false);
  });

  it("chỉ P2028 là transaction quá thời gian", () => {
    expect(isTransactionTimeout(known("P2028"))).toBe(true);
    expect(isTransactionTimeout(known("P2034"))).toBe(false);
    expect(isTransactionTimeout(lockTimeoutError())).toBe(false);
    expect(isTransactionTimeout({ code: "P2028" })).toBe(false);
  });
});

describe("withDeadlockRetry", () => {
  beforeEach(() => {
    resetDeadlockRetryCount();
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("thành công ngay → không thử lại", async () => {
    const run = vi.fn().mockResolvedValue("ok");
    await expect(withDeadlockRetry(run, { label: "test" })).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(1);
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("deadlock 2 lần rồi thành công → chạy lại cả hàm, đếm 2 lần thử lại", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(deadlockError())
      .mockRejectedValueOnce(deadlockError())
      .mockResolvedValue(42);
    await expect(withDeadlockRetry(run, { label: "test", maxAttempts: 3 })).resolves.toBe(42);
    expect(run).toHaveBeenCalledTimes(3);
    expect(getDeadlockRetryCount()).toBe(2);
  });

  it("hết 3 lần vẫn deadlock → 503 SERVER_BUSY", async () => {
    const run = vi.fn().mockRejectedValue(deadlockError());
    const err = await withDeadlockRetry(run, { label: "test" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({
      status: 503,
      code: "SERVER_BUSY",
      message: "Hệ thống đang bận, vui lòng thử lại",
    });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("maxAttempts = 2 → chạy tối đa 2 lần rồi 503", async () => {
    const run = vi.fn().mockRejectedValue(deadlockError());
    await expect(withDeadlockRetry(run, { label: "test", maxAttempts: 2 })).rejects.toMatchObject({
      code: "SERVER_BUSY",
    });
    expect(run).toHaveBeenCalledTimes(2);
    expect(getDeadlockRetryCount()).toBe(1);
  });

  it("không thử lại AppError, 1205 hay lỗi khác", async () => {
    for (const error of [
      unprocessable("PRICE_SOURCE_EMPTY", "x"),
      lockTimeoutError(),
      new Error("x"),
    ]) {
      const run = vi.fn().mockRejectedValue(error);
      await expect(withDeadlockRetry(run, { label: "test" })).rejects.toBe(error);
      expect(run).toHaveBeenCalledTimes(1);
    }
    expect(getDeadlockRetryCount()).toBe(0);
  });

  it("log cảnh báo chỉ có nhãn và lần thử", async () => {
    const run = vi.fn().mockRejectedValueOnce(deadlockError()).mockResolvedValue(1);
    await withDeadlockRetry(run, { label: "pricing.saveDay" });
    expect(logger.warn).toHaveBeenCalledWith("[deadlock] pricing.saveDay: thử lại lần 2/3");
  });
});
