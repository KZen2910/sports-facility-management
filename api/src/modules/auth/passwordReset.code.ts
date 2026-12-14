import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env";

// Mã OTP đặt lại mật khẩu (forgot-password-otp design 2.4, ADR-0031).
// - Sinh bằng crypto.randomInt (không Math.random), 6 chữ số, giữ số 0 ở đầu.
// - Chỉ lưu HMAC-SHA256 với PASSWORD_RESET_SECRET (bí mật nằm ngoài DB): lộ DB không dò được mã. Băm
//   gắn userId nên mã của người này không dùng được cho người khác. Không dùng bcrypt: không gian 10^6
//   dò offline được dù bcrypt, còn HMAC có bí mật thì không.
// - So sánh hằng thời gian. Hàm này KHÔNG ghi log và không trả mã ra ngoài.

export const CODE_LENGTH = 6;

export const generateCode = (): string =>
  randomInt(0, 1_000_000).toString().padStart(CODE_LENGTH, "0");

export const hashCode = (userId: number, code: string): string =>
  createHmac("sha256", env.PASSWORD_RESET_SECRET)
    .update(`pwreset:v1:${userId}:${code}`)
    .digest("hex");

// So băm đã tính (computedHex) với băm lưu: hằng thời gian. storedHex sai độ dài / không phải hex → false,
// không ném lỗi. Tách khỏi hashCode để đặt lại tính HMAC của mã nhập MỘT lần rồi so với mọi dòng còn hiệu lực.
export const hashMatches = (computedHex: string, storedHex: string): boolean => {
  const expected = Buffer.from(computedHex, "hex");
  const stored = Buffer.from(storedHex, "hex");
  if (stored.length !== expected.length) return false;
  return timingSafeEqual(expected, stored);
};

export const verifyCode = (userId: number, code: string, storedHex: string): boolean =>
  hashMatches(hashCode(userId, code), storedHex);

// 32 byte ngẫu nhiên sinh khi khởi động: băm thật không bao giờ bằng giá trị này
const DUMMY_CODE_HASH = randomBytes(32);

// Nhánh không có tài khoản / không có mã còn hiệu lực vẫn tốn cùng chi phí HMAC + so sánh (BR-05c).
// Kết quả bị bỏ.
export const dummyVerify = (code: string): void => {
  const computed = Buffer.from(hashCode(0, code), "hex");
  timingSafeEqual(computed, DUMMY_CODE_HASH);
};
