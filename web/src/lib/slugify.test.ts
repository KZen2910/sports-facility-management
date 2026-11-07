import { describe, expect, it } from "vitest";
import { SLUG_MAX_LENGTH, slugify } from "./slugify";

// TC-180 (BR-03, Q1)
describe("slugify", () => {
  it.each([
    ["Sân Pickleball Ánh Dương", "san-pickleball-anh-duong"],
    ["Đường Đá", "duong-da"],
    ["  A  --  B  ", "a-b"],
    ["Sân #1 (VIP)!", "san-1-vip"],
    ["!!!", ""],
    ["Cầu lông Hoàng Hôn 24/7", "cau-long-hoang-hon-24-7"],
  ])("%s → %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it("chuỗi dạng NFD (copy từ macOS) cho cùng kết quả với NFC", () => {
    const nfd = "Sân Ánh Dương".normalize("NFD");
    expect(slugify(nfd)).toBe("san-anh-duong");
  });

  it("cắt tối đa 100 ký tự và không kết thúc bằng dấu gạch ngang", () => {
    const long = `${"a".repeat(99)} ${"b".repeat(50)}`;
    const slug = slugify(long);
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(slug.endsWith("-")).toBe(false);
    expect(slug).toBe("a".repeat(99));

    expect(slugify("x".repeat(150))).toHaveLength(SLUG_MAX_LENGTH);
  });

  it("kết quả khác rỗng luôn đúng định dạng slug", () => {
    for (const name of ["Sân bóng Hoàng Hôn", "CLB  Pickleball -- Sao Mai", "Ê Ơ Ư Ă Â"]) {
      expect(slugify(name)).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });
});
