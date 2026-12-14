import type { Request } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Giới hạn chặt hơn mức chung cho đăng nhập / đăng ký (BR-10).
// Khi NODE_ENV=test nới lên 1000 để test tự động không bị chặn; test 429 dựng
// limiter riêng bằng createRateLimiter với limit nhỏ.

const TEST_LIMIT = 1000;
const isTest = env.NODE_ENV === "test";

export const LOGIN_LIMIT = {
  windowMs: 15 * 60_000,
  limit: isTest ? TEST_LIMIT : 10,
  message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút",
} as const;

export const REGISTER_LIMIT = {
  windowMs: 60 * 60_000,
  limit: isTest ? TEST_LIMIT : 5,
  message: "Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau 1 giờ",
} as const;

// Đăng nhập: chỉ đếm lần sai (Q-QA-08), nên nhiều người chung wifi đăng nhập đúng không chặn nhau.
// Khi đã chạm giới hạn thì từ chối cả lần nhập đúng (AC-02.7).
export const loginLimiter = createRateLimiter({ ...LOGIN_LIMIT, skipSuccessfulRequests: true });

export const registerLimiter = createRateLimiter(REGISTER_LIMIT);

// ----- Quên mật khẩu bằng OTP (forgot-password-otp BR-07, ADR-0031) -----
// Hai bộ đếm RIÊNG, 5 request / 15 phút / IP, đếm MỌI request (thành công lẫn thất bại), đứng TRƯỚC
// validate để request sai dữ liệu cũng bị đếm. Chốt bảo mật nên KHÔNG được nới cho E2E: E2E giữ số
// request mỗi route <= 4 mỗi lần chạy. NODE_ENV=test nới 1000; test 429 dựng limiter nhỏ riêng.
const RESET_RATE_MESSAGE = "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút";

export const FORGOT_PASSWORD_LIMIT = {
  windowMs: 15 * 60_000,
  limit: isTest ? TEST_LIMIT : 5,
  message: RESET_RATE_MESSAGE,
} as const;

export const RESET_PASSWORD_LIMIT = {
  windowMs: 15 * 60_000,
  limit: isTest ? TEST_LIMIT : 5,
  message: RESET_RATE_MESSAGE,
} as const;

export const forgotPasswordLimiter = createRateLimiter(FORGOT_PASSWORD_LIMIT);
export const resetPasswordLimiter = createRateLimiter(RESET_PASSWORD_LIMIT);

// ----- Giới hạn theo EMAIL (people review L-1, 2026-11-24) -----
// Bổ sung cho loginLimiter (theo IP): kẻ đoán mật khẩu đổi IP liên tục (botnet, proxy) vẫn chỉ thử
// được 5 lần sai / 15 phút cho MỘT email.
// - Đếm: 401 INVALID_CREDENTIALS và 403 ACCOUNT_DISABLED (cả hai là "thử sai" từ phía kẻ đoán; 403
//   chỉ trả khi mật khẩu đúng nhưng tài khoản ngừng – vẫn đếm để không thành kênh thử vô hạn). 400
//   (sai dữ liệu), 200, 429 không đếm.
// - Email KHÔNG tồn tại cũng đếm như email có thật (cùng 401, cùng bộ đếm, cùng câu 429) → không dò
//   được email nào đã đăng ký.
// - Khoá `login-email:<email đã chuẩn hoá>`: đặt SAU validate(loginSchema) nên req.body.email đã
//   trim + chữ thường (auth BR-02) – "A@x.vn " và "a@x.vn" chung một bộ đếm.
// - Đăng nhập ĐÚNG không đếm nhưng KHÔNG reset bộ đếm (chọn 2026-11-24): giống loginLimiter và giới
//   hạn đổi mật khẩu (skipSuccessfulRequests, không resetKey); số lần sai tự hết sau 15 phút. Reset
//   khi đúng không thêm an toàn (người có mật khẩu đúng đã vào được) mà thêm một nhánh code phải giải
//   thích; khi đã chạm giới hạn thì từ chối cả lần đúng (như AC-02.7).
// - Câu 429 giống hệt loginLimiter: người dùng không phân biệt được giới hạn nào, web không đổi.
// - Đánh đổi đã chấp nhận: người biết email có thể làm chủ tài khoản bị chặn đăng nhập tối đa 15
//   phút. Lưu trong bộ nhớ: khởi động lại API là reset (như loginLimiter).
export const LOGIN_EMAIL_USER_LIMIT = 5;

export const LOGIN_EMAIL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: isTest ? TEST_LIMIT : LOGIN_EMAIL_USER_LIMIT,
  message: LOGIN_LIMIT.message,
} as const;

// body không có email dạng chuỗi (gắn nhầm trước validate) → về theo IP
export const loginEmailRateKey = (req: Request): string => {
  const email: unknown = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" && email !== ""
    ? `login-email:${email.trim().toLowerCase()}`
    : clientKey(req);
};

// Chỉ 401 / 403 là "không thành công" (bị đếm)
export const countsAsFailedLogin = (statusCode: number): boolean =>
  statusCode === 401 || statusCode === 403;

export const createLoginEmailLimiter = (limit: number = LOGIN_EMAIL_LIMIT.limit) =>
  createRateLimiter({
    ...LOGIN_EMAIL_LIMIT,
    limit,
    keyGenerator: loginEmailRateKey,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => !countsAsFailedLogin(res.statusCode),
  });

export const loginEmailLimiter = createLoginEmailLimiter();
