import { describe, expect, it } from "vitest";
import { QUICK_SEARCH_INVALID, quickSearchQuerySchema } from "./quickSearch.schema";

// TC-137 (ux-power BE-11)

const parse = (input: unknown) => quickSearchQuerySchema.safeParse(input);
const q = (input: unknown) => {
  const r = parse({ q: input });
  return r.success ? r.data.q : null;
};

describe("TC-137: schema q", () => {
  it("thiếu, rỗng, chỉ khoảng trắng, 1 chữ cái, 101 ký tự, mảng, kiểu khác → không hợp lệ", () => {
    for (const input of [
      undefined,
      "",
      "   ",
      "\n\t",
      "a",
      "ă",
      "x".repeat(101),
      ["a", "b"],
      5,
      {},
    ]) {
      const r = parse({ q: input });
      expect(r.success, JSON.stringify(input)).toBe(false);
      if (!r.success) expect(r.error.issues[0]?.message).toBe(QUICK_SEARCH_INVALID);
    }
    expect(parse({}).success).toBe(false);
    expect(parse({ q: ["a", "b"] }).success).toBe(false);
  });

  it("1 chữ số, #5, đúng 100 ký tự hợp lệ", () => {
    expect(q("7")).toBe("7");
    expect(q("#5")).toBe("#5");
    expect(q("x".repeat(100))).toBe("x".repeat(100));
  });

  it("cắt, gộp khoảng trắng, NFC", () => {
    expect(q("  nguyen   \n van\tan  ")).toBe("nguyen van an");
    const nfd = "Nguyễn"; // ễ dạng tổ hợp
    expect(q(nfd)).toBe("Nguyễn");
    // độ dài tính sau chuẩn hoá: 100 ký tự NFC nhưng > 100 mã nếu NFD
    expect(q("ễ".repeat(100).normalize("NFD"))).toBe("ễ".repeat(100));
  });

  it("tham số lạ bị bỏ", () => {
    const r = parse({ q: "an", venueId: "4", role: "ADMIN", scope: "all" });
    expect(r.success && r.data).toEqual({ q: "an" });
  });
});
