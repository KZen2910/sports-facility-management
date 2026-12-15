import { describe, expect, it } from "vitest";
import { linearScale, niceTicks } from "./scale";

// admin-analytics TC-1229
describe("scale (TC-1229)", () => {
  it("linearScale ánh xạ domain → range, domain suy biến về giữa", () => {
    const s = linearScale([0, 100], [200, 0]);
    expect(s(0)).toBe(200);
    expect(s(50)).toBe(100);
    expect(s(100)).toBe(0);
    expect(linearScale([5, 5], [0, 10])(5)).toBe(5);
  });

  it("miền luôn chứa 0 khi có số âm; tick đẹp, không NaN", () => {
    const t = niceTicks(-3_800_000, 3_200_000, 4);
    expect(t.min).toBeLessThanOrEqual(-3_800_000);
    expect(t.max).toBeGreaterThanOrEqual(3_200_000);
    expect(t.ticks).toContain(0);
    expect(t.ticks.every((x) => Number.isFinite(x))).toBe(true);
    expect(t.step).toBe(2_000_000);
  });

  it("mọi giá trị 0 vẫn ra trục hợp lệ", () => {
    const t = niceTicks(0, 0);
    expect(t.min).toBe(0);
    expect(t.max).toBeGreaterThan(0);
    expect(t.ticks.length).toBeGreaterThanOrEqual(2);
  });

  it("một điểm dương: min = 0, max bao trọn", () => {
    const t = niceTicks(7, 7, 4);
    expect(t.min).toBe(0);
    expect(t.max).toBeGreaterThanOrEqual(7);
  });

  it("integer: không vạch lẻ (0,5) cho số đếm / tiền đồng", () => {
    expect(niceTicks(0, 0, 4, { integer: true }).ticks).toEqual([0, 1]);
    expect(niceTicks(0, 3, 4, { integer: true }).ticks.every(Number.isInteger)).toBe(true);
    expect(niceTicks(0, 1, 4).ticks).toContain(0.5);
  });

  it("đầu vào không hữu hạn không sinh NaN", () => {
    const t = niceTicks(Number.NaN, Number.POSITIVE_INFINITY);
    expect(t.ticks.every((x) => Number.isFinite(x))).toBe(true);
  });
});
