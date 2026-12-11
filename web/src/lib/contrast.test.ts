import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

describe("contrastRatio (TC-429)", () => {
  it("đen / trắng = 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });
  it("#767676 / trắng ≈ 4,54", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
  it("cặp giống nhau = 1; không phụ thuộc thứ tự; nhận #rgb", () => {
    expect(contrastRatio("#0f6b3a", "#0f6b3a")).toBe(1);
    expect(contrastRatio("#fff", "#000")).toBeCloseTo(contrastRatio("#000", "#fff"), 10);
  });
  it("màu sai ném lỗi", () => {
    expect(() => contrastRatio("red", "#fff")).toThrow();
  });
});
