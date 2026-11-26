import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { rawCount, rawDecimal } from "./dashboard.sql";

// admin-dashboard TC-013 (unit, design 2.3): đọc SUM(DECIMAL) / COUNT từ câu raw. Tiền KHÔNG qua
// number ở bất kỳ bước nào: tổng vượt Number.MAX_SAFE_INTEGER (2^53 − 1) vẫn đúng từng chữ số.

describe("admin-dashboard TC-013: rawDecimal, rawCount", () => {
  it.each([
    ["9999999999990", "9999999999990"],
    ["90071992547409931", "90071992547409931"], // > 2^53
    ["123456789012345678901234", "123456789012345678901234"],
    [new Prisma.Decimal("90071992547409931"), "90071992547409931"],
    [750000, "750000"],
    [null, "0"],
    [undefined, "0"],
  ])("%s → %s", (raw, expected) => {
    const d = rawDecimal(raw);
    expect(d.toFixed(0)).toBe(expected);
    expect(d.toFixed(0)).toMatch(/^\d+$/);
  });

  it("COUNT (BIGINT) → number", () => {
    expect(rawCount(5n)).toBe(5);
    expect(rawCount("12")).toBe(12);
    expect(rawCount(null)).toBe(0);
  });
});
