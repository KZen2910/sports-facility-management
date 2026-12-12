import { describe, expect, it } from "vitest";
import { MOTION_MS, REVEAL_MAX_STEPS } from "./motion";
import { shouldDefer, staggerDelay } from "./reveal";

describe("staggerDelay (TC-651)", () => {
  it("0, 60, 120, 180, 240, 300 rồi giữ 300 (tối đa 6 bậc)", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(staggerDelay)).toEqual([
      0, 60, 120, 180, 240, 300, 300, 300, 300,
    ]);
  });
  it("chỉ số âm không cho độ trễ âm", () => {
    expect(staggerDelay(-3)).toBe(0);
  });
  it("khớp hằng chung", () => {
    expect(MOTION_MS.revealStagger).toBe(60);
    expect(MOTION_MS.revealDuration).toBe(400);
    expect(REVEAL_MAX_STEPS).toBe(5);
  });
});

describe("shouldDefer", () => {
  it("dưới màn hình → hoãn; chạm mép hoặc đã thấy → không", () => {
    expect(shouldDefer({ top: 900 }, 800)).toBe(true);
    expect(shouldDefer({ top: 800 }, 800)).toBe(true);
    expect(shouldDefer({ top: 799 }, 800)).toBe(false);
    expect(shouldDefer({ top: -50 }, 800)).toBe(false);
    expect(shouldDefer({ top: 0 }, 800)).toBe(false);
  });
});
