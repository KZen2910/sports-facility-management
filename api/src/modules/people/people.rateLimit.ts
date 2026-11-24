import type { Request } from "express";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Bộ đếm ghi CHUNG của 5 route ghi people (BR-13, Q10, Q-QA-07): 30 lần / 15 phút / TÀI KHOẢN Quản
// lý, đếm MỌI kết quả (201 / 200 / 4xx). Gắn sau requireAuth + requireRole(ADMIN) + demo guard
// (khách / nhân viên / Quản lý demo bị 403 trước, không tốn lượt), TRƯỚC validate. Giá trị CỐ ĐỊNH
// trong code, không đọc biến môi trường. Lưu trong bộ nhớ: khởi động lại API là reset (ghi ở
// docs/api/README.md). NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ.

export const PEOPLE_WRITE_USER_LIMIT = 30;
const TEST_LIMIT = 1000;
export const PEOPLE_WRITE_MESSAGE = "Bạn thao tác quá nhanh, vui lòng thử lại sau";

export const peopleWriteLimitFor = (nodeEnv: string | undefined) =>
  ({
    windowMs: 15 * 60_000,
    limit: nodeEnv === "test" ? TEST_LIMIT : PEOPLE_WRITE_USER_LIMIT,
    message: PEOPLE_WRITE_MESSAGE,
  }) as const;

// Tiền tố riêng: không chung bộ đếm với huỷ hộ (admin-cancel:user:<id>)
export const peopleWriteRateKey = (req: Request): string =>
  req.user ? `admin-people:user:${req.user.id}` : clientKey(req);

export const createPeopleWriteLimiter = (limit: number = peopleWriteLimitFor(env.NODE_ENV).limit) =>
  createRateLimiter({
    ...peopleWriteLimitFor(env.NODE_ENV),
    limit,
    keyGenerator: peopleWriteRateKey,
  });

export const peopleWriteLimiter = createPeopleWriteLimiter();
