import { describe, expect, it, vi } from "vitest";
import { newPasswordSchema } from "../auth/auth.schema";
import {
  TEMP_PASSWORD_ALPHABET,
  TEMP_PASSWORD_DIGITS,
  TEMP_PASSWORD_LOWER,
  TEMP_PASSWORD_UPPER,
  generateTempPassword,
} from "./tempPassword";

// people TC-096, TC-097 (BR-03, design 2.5)
describe("generateTempPassword", () => {
  it("people TC-096: 1000 lần – 12 ký tự, đúng bảng 57 ký tự, đủ 3 loại, thoả newPasswordSchema", () => {
    expect(TEMP_PASSWORD_ALPHABET).toHaveLength(57);
    for (const ch of "0O1lI") expect(TEMP_PASSWORD_ALPHABET).not.toContain(ch);
    const seen = new Set<string>();
    const used = new Set<string>();
    const upper = new Set<number>();
    const lower = new Set<number>();
    const digit = new Set<number>();
    for (let n = 0; n < 1000; n++) {
      const p = generateTempPassword();
      expect(p).toHaveLength(12);
      expect([...p].every((c) => TEMP_PASSWORD_ALPHABET.includes(c))).toBe(true);
      expect(/[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p)).toBe(true);
      expect(/[0O1lI]/.test(p)).toBe(false);
      expect(newPasswordSchema.safeParse(p).success).toBe(true);
      seen.add(p);
      [...p].forEach((c, i) => {
        used.add(c);
        if (TEMP_PASSWORD_UPPER.includes(c)) upper.add(i);
        if (TEMP_PASSWORD_LOWER.includes(c)) lower.add(i);
        if (TEMP_PASSWORD_DIGITS.includes(c)) digit.add(i);
      });
    }
    expect(seen.size).toBe(1000);
    expect(used.size).toBe(57);
    expect([upper.size, lower.size, digit.size]).toEqual([12, 12, 12]);
  });

  it("people TC-097: chỉ dùng nguồn randomInt (không Math.random), cận trên đúng kích thước bảng", () => {
    const mathRandom = vi.spyOn(Math, "random");
    generateTempPassword();
    expect(mathRandom).not.toHaveBeenCalled();
    mathRandom.mockRestore();

    const calls: number[] = [];
    const a = generateTempPassword((max) => {
      calls.push(max);
      return 0;
    });
    expect(generateTempPassword(() => 0)).toBe(a); // nguồn cố định → kết quả tất định
    expect(calls.slice(0, 12)).toEqual([24, 25, 8, 57, 57, 57, 57, 57, 57, 57, 57, 57]);
    expect(calls.slice(12)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  });
});
