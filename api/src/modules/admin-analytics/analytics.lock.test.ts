import { afterEach, describe, expect, it } from "vitest";
import { AppError } from "../../lib/errors";
import {
  MAX_ANALYTICS_GLOBAL,
  MAX_ANALYTICS_PER_USER,
  analyticsLock,
  createAnalyticsLock,
} from "./analytics.lock";

// admin-analytics TC-1269 (QA, bước 7): giá trị THẬT của trần đồng thời A1–A5 (analytics.lock.int.test.ts
// chỉ thử với khoá nhỏ 2 / 3 do test tự dựng). Ngân sách pool 10 kết nối: 6 cho A1–A5 + 2 file Excel.

const errorOf = (fn: () => void): AppError => {
  try {
    fn();
  } catch (err) {
    if (err instanceof AppError) return err;
  }
  throw new Error("không ném AppError");
};

describe("TC-1269: trần đồng thời A1–A5 theo cấu hình thật", () => {
  afterEach(() => analyticsLock.reset());

  it("hằng số: 6 mỗi tài khoản, 6 toàn hệ thống", () => {
    expect(MAX_ANALYTICS_PER_USER).toBe(6);
    expect(MAX_ANALYTICS_GLOBAL).toBe(6);
  });

  it("khoá dùng chung của route: 6 request của một tài khoản qua, thứ 7 → 429 TOO_MANY_REQUESTS", () => {
    for (let i = 0; i < 6; i++) analyticsLock.acquire(1);
    const err = errorOf(() => analyticsLock.acquire(1));
    expect([err.status, err.code]).toEqual([429, "TOO_MANY_REQUESTS"]);
    expect(analyticsLock.size).toBe(6);
  });

  it("hệ thống đã đủ 6 (nhiều tài khoản) → tài khoản khác nhận 503 SERVER_BUSY", () => {
    for (let i = 0; i < 3; i++) analyticsLock.acquire(1);
    for (let i = 0; i < 3; i++) analyticsLock.acquire(2);
    const err = errorOf(() => analyticsLock.acquire(3));
    expect([err.status, err.code]).toEqual([503, "SERVER_BUSY"]);
  });

  it("nhả một chỗ thì request kế tiếp qua; nhả hai lần chỉ tính một", () => {
    const releases = Array.from({ length: 6 }, () => analyticsLock.acquire(1));
    releases[0]?.();
    releases[0]?.();
    expect(analyticsLock.size).toBe(5);
    analyticsLock.acquire(1)();
    expect(analyticsLock.size).toBe(5);
  });

  it("createAnalyticsLock() không tham số cùng mặc định với khoá của route", () => {
    const lock = createAnalyticsLock();
    for (let i = 0; i < 6; i++) lock.acquire(1);
    expect(errorOf(() => lock.acquire(1)).status).toBe(429);
  });
});
