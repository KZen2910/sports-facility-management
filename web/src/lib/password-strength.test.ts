import { describe, expect, it } from "vitest";
import { newPasswordSchema } from "@/lib/validation/auth";
import { meetsPasswordPolicy, passwordStrength } from "./password-strength";

// Đợt 4, mục 4.4: hàm thuần độ mạnh mật khẩu, khớp chính sách hiện có.

describe("passwordStrength", () => {
  it("chưa nhập → null", () => {
    expect(passwordStrength("")).toBeNull();
  });

  it.each(["a", "abc123", "abcdefgh", "12345678", "mậtkhẩu"])(
    "%s: Yếu (chưa đạt chính sách)",
    (password) => {
      expect(meetsPasswordPolicy(password)).toBe(false);
      expect(passwordStrength(password)).toMatchObject({
        level: "weak",
        label: "Yếu",
        segments: 1,
      });
    },
  );

  it("quá 64 ký tự: Yếu (API từ chối)", () => {
    expect(passwordStrength(`a1${"x".repeat(63)}`)?.level).toBe("weak");
  });

  it("đạt chính sách nhưng ngắn: Vừa", () => {
    expect(passwordStrength("abcd1234")).toMatchObject({
      level: "fair",
      label: "Vừa",
      segments: 2,
    });
    expect(passwordStrength("abcd123!")?.level).toBe("fair");
    expect(passwordStrength("abcdefgh1234")?.level).toBe("fair");
  });

  it("từ 12 ký tự có ký tự đặc biệt: Mạnh", () => {
    expect(passwordStrength("abcdefg1234!")).toMatchObject({
      level: "strong",
      label: "Mạnh",
      segments: 3,
    });
  });

  it("từ 16 ký tự: Mạnh dù không có ký tự đặc biệt", () => {
    expect(passwordStrength("abcdefghij123456")?.level).toBe("strong");
  });

  it("khoảng trắng không tính là ký tự đặc biệt", () => {
    expect(passwordStrength("abcdef 12345")?.level).toBe("fair");
  });

  it("mức Yếu trùng đúng với việc Zod từ chối; Vừa / Mạnh thì Zod chấp nhận", () => {
    const samples = ["abc", "abcdefgh", "12345678", "abcd1234", "abcdefg1234!", "x".repeat(70)];
    for (const password of samples) {
      const strength = passwordStrength(password);
      expect(strength).not.toBeNull();
      expect(strength?.level === "weak").toBe(!newPasswordSchema.safeParse(password).success);
    }
  });
});
