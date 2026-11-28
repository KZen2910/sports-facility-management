import { createHmac, timingSafeEqual } from "node:crypto";

// Mã QR check-in ký HMAC, không lưu DB (ADR-0015). Hàm thuần: nhận bí mật và "bây giờ" làm tham số,
// không đọc env / DB, không log (mã và chữ ký là dữ liệu nhạy cảm).
//
//   SFC1.<bookingId>.<exp>.<sig>
//   exp = giây Unix của endAt đơn; sig = base64url(HMAC-SHA256(secret, "SFC1.<bookingId>.<exp>")) cắt 22 ký tự

export const CHECK_IN_CODE_VERSION = "SFC1";
export const CHECK_IN_CODE_MAX_LENGTH = 100;
const SIG_LENGTH = 22; // 22 ký tự base64url = 132 bit chuỗi, giữ 128 bit thông tin

// Không số 0 đứng đầu để mỗi (id, exp) chỉ có đúng một chuỗi hợp lệ; id ≤ INT của MySQL
const CODE_PATTERN = /^SFC1\.([1-9]\d{0,9})\.([1-9]\d{0,11})\.([A-Za-z0-9_-]{22})$/;
const MAX_BOOKING_ID = 2_147_483_647;

const signatureOf = (bookingId: number, exp: number, secret: string): string =>
  createHmac("sha256", secret)
    .update(`${CHECK_IN_CODE_VERSION}.${bookingId}.${exp}`)
    .digest("base64url")
    .slice(0, SIG_LENGTH);

export const expSecondsOf = (endAt: Date): number => Math.floor(endAt.getTime() / 1000);

export const signCheckInCode = (bookingId: number, exp: number, secret: string): string =>
  `${CHECK_IN_CODE_VERSION}.${bookingId}.${exp}.${signatureOf(bookingId, exp, secret)}`;

export type CheckInCodeResult =
  { ok: true; bookingId: number; exp: number } | { ok: false; reason: "INVALID" | "EXPIRED" };

const INVALID: CheckInCodeResult = { ok: false, reason: "INVALID" };

// Định dạng sai, sai phiên bản, sai chữ ký đều trả INVALID (không nói lý do). Chỉ khi chữ ký đúng
// mới xét hết hạn: sau `exp` (now ≥ exp) → EXPIRED.
export const verifyCheckInCode = (
  code: string,
  secret: string,
  now: Date = new Date(),
): CheckInCodeResult => {
  if (typeof code !== "string" || code.length > CHECK_IN_CODE_MAX_LENGTH) return INVALID;
  const match = CODE_PATTERN.exec(code);
  if (!match) return INVALID;
  const bookingId = Number(match[1]);
  const exp = Number(match[2]);
  const sig = match[3] ?? "";
  if (bookingId > MAX_BOOKING_ID || !Number.isSafeInteger(exp)) return INVALID;

  const given = Buffer.from(sig, "utf8");
  const expected = Buffer.from(signatureOf(bookingId, exp, secret), "utf8");
  // Regex đã ép 22 ký tự ASCII nên hai buffer cùng độ dài; kiểm lại vì timingSafeEqual ném lỗi nếu lệch
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return INVALID;

  if (now.getTime() >= exp * 1000) return { ok: false, reason: "EXPIRED" };
  return { ok: true, bookingId, exp };
};
