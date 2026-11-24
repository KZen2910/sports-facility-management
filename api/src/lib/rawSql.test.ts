import { describe, expect, it } from "vitest";
import { isTrue, rawUtcDate } from "./rawSql";

describe("isTrue", () => {
  it("1 / 1n / '1' / true → true; còn lại false", () => {
    for (const v of [1, 1n, "1", true]) expect(isTrue(v)).toBe(true);
    for (const v of [0, 0n, "0", false, null, undefined, 2, "abc"]) expect(isTrue(v)).toBe(false);
  });
});

describe("rawUtcDate", () => {
  it("chuỗi DATETIME của MySQL đọc là giờ UTC; Date giữ nguyên; null giữ null", () => {
    expect(rawUtcDate("2026-11-24 02:00:00.000")?.toISOString()).toBe("2026-11-24T02:00:00.000Z");
    expect(rawUtcDate("2026-11-24 02:00:00")?.toISOString()).toBe("2026-11-24T02:00:00.000Z");
    const d = new Date("2026-11-24T02:00:00.000Z");
    expect(rawUtcDate(d)).toBe(d);
    expect(rawUtcDate(null)).toBeNull();
  });
});
