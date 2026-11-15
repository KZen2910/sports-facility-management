import type { Request } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Giới hạn thử đổi mật khẩu (design my-account 2.5 [Q13], TL-11): 5 lần SAI mật khẩu hiện tại
// (422) / 15 phút / TÀI KHOẢN. 400 (gõ sai quy tắc), 204, 409 không bị đếm. Vượt → 429 kể cả lần
// nhập đúng (AC-05.4). express-rate-limit tăng bộ đếm khi request TỚI và trừ lại khi request
// "thành công", nên 10 request sai gửi song song không lọt quá 5.
// Khoá theo tài khoản: nhiều người chung wifi không chặn nhau; kẻ có cookie đổi IP vẫn bị đếm.
// Tiền tố "pwd:" để không chung bộ đếm với bookingLimiter ("user:<id>") nếu sau này dùng chung store.
// Lưu trong bộ nhớ: khởi động lại API là reset (chấp nhận ở bản 1, như loginLimiter).
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createMeRouter({ passwordLimiter })).

const TEST_LIMIT = 1000;
export const PASSWORD_USER_LIMIT = 5;

export const PASSWORD_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : PASSWORD_USER_LIMIT,
  message: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
} as const;

// Đặt SAU requireAuth nên luôn có req.user; không có (gắn nhầm) → về theo IP
export const passwordRateKey = (req: Request): string =>
  req.user ? `pwd:user:${req.user.id}` : clientKey(req);

export const createPasswordLimiter = (limit: number = PASSWORD_LIMIT.limit) =>
  createRateLimiter({
    ...PASSWORD_LIMIT,
    limit,
    keyGenerator: passwordRateKey,
    skipSuccessfulRequests: true,
    // Chỉ lần sai mật khẩu hiện tại (422) bị tính là "không thành công"
    requestWasSuccessful: (_req, res) => res.statusCode !== 422,
  });

export const passwordLimiter = createPasswordLimiter();
