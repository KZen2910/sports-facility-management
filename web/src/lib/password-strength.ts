// Độ mạnh mật khẩu mới (đợt 4, mục 4.4). Chỉ để gợi ý người dùng: KHÔNG đổi luật validate (Zod ở
// lib/validation/auth.ts và API giữ nguyên: 8–64 ký tự, có chữ Latin và số).

export type PasswordStrengthLevel = "weak" | "fair" | "strong";

export type PasswordStrength = {
  level: PasswordStrengthLevel;
  /** Số đoạn của thanh độ mạnh được tô: 1, 2 hoặc 3. */
  segments: 1 | 2 | 3;
  label: string;
};

export const PASSWORD_STRENGTH_LABEL: Record<PasswordStrengthLevel, string> = {
  weak: "Yếu",
  fair: "Vừa",
  strong: "Mạnh",
};

const POLICY_MIN = 8;
const POLICY_MAX = 64;
const LONG = 12;
const VERY_LONG = 16;

/** Đạt chính sách hiện có (cùng luật newPasswordSchema): 8–64 ký tự, có chữ Latin và chữ số. */
export function meetsPasswordPolicy(password: string): boolean {
  return (
    password.length >= POLICY_MIN &&
    password.length <= POLICY_MAX &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password)
  );
}

/**
 * Chưa nhập → null (không hiện thanh).
 * - Yếu: chưa đạt chính sách.
 * - Vừa: đạt chính sách nhưng ngắn / không có ký tự đặc biệt.
 * - Mạnh: đạt chính sách và (từ 12 ký tự có ký tự đặc biệt, hoặc từ 16 ký tự).
 * "Ký tự đặc biệt" là ký tự không phải chữ Latin, số hay khoảng trắng.
 */
export function passwordStrength(password: string): PasswordStrength | null {
  if (password.length === 0) return null;
  const level = levelOf(password);
  return {
    level,
    segments: level === "weak" ? 1 : level === "fair" ? 2 : 3,
    label: PASSWORD_STRENGTH_LABEL[level],
  };
}

function levelOf(password: string): PasswordStrengthLevel {
  if (!meetsPasswordPolicy(password)) return "weak";
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  if (password.length >= VERY_LONG || (password.length >= LONG && hasSpecial)) return "strong";
  return "fair";
}
