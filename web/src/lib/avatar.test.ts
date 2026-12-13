import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { AVATAR_COLORS, avatarColor, initialOf } from "./avatar";

describe("initialOf (account-tabs Q7)", () => {
  it.each([
    ["Nguyễn Văn An", "A"],
    ["  Trần   thị bình  ", "B"],
    ["đặng", "Đ"],
    ["An", "A"],
    ["", "?"],
    ["   ", "?"],
  ])("%j → %s", (name, expected) => {
    expect(initialOf(name)).toBe(expected);
  });

  it("chuẩn hoá NFD về NFC trước khi lấy chữ", () => {
    expect(initialOf("Lê Ân".normalize("NFD"))).toBe("Â");
  });
});

describe("avatarColor", () => {
  it("cố định theo id % 8", () => {
    expect(avatarColor(1)).toBe(AVATAR_COLORS[1]);
    expect(avatarColor(9)).toBe(avatarColor(1));
    expect(avatarColor(0)).toBe(AVATAR_COLORS[0]);
    expect(avatarColor(-1)).toBe(AVATAR_COLORS[7]);
  });

  it("8 màu, chữ trắng đạt tương phản AA (≥ 4,5:1)", () => {
    expect(AVATAR_COLORS).toHaveLength(8);
    for (const color of AVATAR_COLORS) {
      expect(contrastRatio("#ffffff", color)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
