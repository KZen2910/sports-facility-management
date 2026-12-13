import type { Request } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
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

// Tuỳ chọn email (account-tabs design 9.2.2, BR-15): 30 lần / 15 phút / TÀI KHOẢN, đếm mọi request đã
// qua guard vai trò và demo (403 không tốn lượt). Khoá `notify-prefs:user:<id>`.
export const NOTIFICATION_PREFS_USER_LIMIT = 30;

export const NOTIFICATION_PREFS_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : NOTIFICATION_PREFS_USER_LIMIT,
  message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
} as const;

export const notificationPrefsRateKey = (req: Request): string =>
  req.user ? `notify-prefs:user:${req.user.id}` : clientKey(req);

export const createNotificationPrefsLimiter = (limit: number = NOTIFICATION_PREFS_LIMIT.limit) =>
  createRateLimiter({
    ...NOTIFICATION_PREFS_LIMIT,
    limit,
    keyGenerator: notificationPrefsRateKey,
  });

export const notificationPrefsLimiter = createNotificationPrefsLimiter();

// Thu hồi phiên đăng nhập (account-tabs design 9.2.4, BR-15): 20 lần / 15 phút / TÀI KHOẢN, MỘT bộ đếm
// chung cho DELETE /sessions/:id và DELETE /sessions. Đặt SAU demo guard (403 không tốn lượt).
export const SESSION_REVOKE_USER_LIMIT = 20;

export const SESSION_REVOKE_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : SESSION_REVOKE_USER_LIMIT,
  message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
} as const;

export const sessionRevokeRateKey = (req: Request): string =>
  req.user ? `session-revoke:user:${req.user.id}` : clientKey(req);

export const createSessionRevokeLimiter = (limit: number = SESSION_REVOKE_LIMIT.limit) =>
  createRateLimiter({ ...SESSION_REVOKE_LIMIT, limit, keyGenerator: sessionRevokeRateKey });

export const sessionRevokeLimiter = createSessionRevokeLimiter();

// Khách huỷ đơn (review bảo mật M-1, ux-power PR-1): 20 lần / 15 phút / TÀI KHOẢN, MỘT bộ đếm chung
// cho POST /me/bookings/:id/cancel và /cancel/undo (huỷ → hoàn tác → huỷ… không lặp vô hạn, và không
// bắt 20 email huỷ / 15 phút vào hàng đợi hẹn giờ). Đặt SAU requireRole, TRƯỚC validate; đếm mọi kết quả.
// Limiter chống lạm dụng tài nguyên (không phải chốt đăng nhập) → nới theo E2E_RELAX_RATE_LIMIT như
// checkInLimiter: mọi test E2E dùng chung một tài khoản khách và huỷ đơn khi dọn dẹp.
export const CUSTOMER_CANCEL_USER_LIMIT = 20;

export const CUSTOMER_CANCEL_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(CUSTOMER_CANCEL_USER_LIMIT),
  message: "Bạn huỷ đơn quá nhiều lần, vui lòng thử lại sau 15 phút",
} as const;

export const customerCancelRateKey = (req: Request): string =>
  req.user ? `customer-cancel:user:${req.user.id}` : clientKey(req);

export const createCustomerCancelLimiter = (limit: number = CUSTOMER_CANCEL_LIMIT.limit) =>
  createRateLimiter({ ...CUSTOMER_CANCEL_LIMIT, limit, keyGenerator: customerCancelRateKey });

export const customerCancelLimiter = createCustomerCancelLimiter();
