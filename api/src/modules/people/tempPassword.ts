import { randomInt } from "node:crypto";

// Mật khẩu tạm do máy chủ sinh (people design 2.5, BR-03, Q1). Hàm thuần, KHÔNG log, KHÔNG lưu bản
// gốc; chỉ xuất hiện trong response 201 / 200 có Cache-Control: no-store.
//
// Bảng 57 ký tự, bỏ ký tự dễ nhầm khi đọc / gõ lại: I, O (chữ hoa), l (chữ thường), 0, 1 (chữ số).
// 12 ký tự = 1 chữ hoa + 1 chữ thường + 1 chữ số bắt buộc + 9 ký tự từ cả bảng, rồi xáo Fisher–Yates
// để vị trí ký tự bắt buộc không cố định. Mọi lựa chọn dùng crypto.randomInt (CSPRNG, không lệch
// modulo); KHÔNG Math.random. ≈ 12 × log2(57) − (phần mất do 3 ký tự bắt buộc) ≈ 70 bit.
// Luôn thoả newPasswordSchema (auth BR-03: ≥ 8 ký tự, có chữ và số).

export const TEMP_PASSWORD_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const TEMP_PASSWORD_LOWER = "abcdefghijkmnopqrstuvwxyz";
export const TEMP_PASSWORD_DIGITS = "23456789";
export const TEMP_PASSWORD_ALPHABET =
  TEMP_PASSWORD_UPPER + TEMP_PASSWORD_LOWER + TEMP_PASSWORD_DIGITS;
export const TEMP_PASSWORD_LENGTH = 12;

// Số nguyên ngẫu nhiên trong [0, max). Tham số để test truyền nguồn tất định / spy (TC-097).
export type RandomInt = (max: number) => number;
const secureRandomInt: RandomInt = (max) => randomInt(max);

const pick = (chars: string, rand: RandomInt): string => {
  const ch = chars[rand(chars.length)];
  if (ch === undefined) throw new Error("randomInt trả giá trị ngoài khoảng");
  return ch;
};

export const generateTempPassword = (rand: RandomInt = secureRandomInt): string => {
  const chars = [
    pick(TEMP_PASSWORD_UPPER, rand),
    pick(TEMP_PASSWORD_LOWER, rand),
    pick(TEMP_PASSWORD_DIGITS, rand),
  ];
  while (chars.length < TEMP_PASSWORD_LENGTH) chars.push(pick(TEMP_PASSWORD_ALPHABET, rand));
  // Fisher–Yates: j ∈ [0, i]
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    const a = chars[i];
    const b = chars[j];
    if (a === undefined || b === undefined) throw new Error("randomInt trả giá trị ngoài khoảng");
    chars[i] = b;
    chars[j] = a;
  }
  return chars.join("");
};
