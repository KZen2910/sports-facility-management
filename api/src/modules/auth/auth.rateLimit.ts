import { env } from "../../config/env";
import { createRateLimiter } from "../../middlewares/rateLimit";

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
