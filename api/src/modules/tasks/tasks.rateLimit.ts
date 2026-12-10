import type { Request } from "express";
import { MemoryStore, type Store } from "express-rate-limit";
import { env } from "../../config/env";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Bộ đếm ghi CHUNG của 5 route ghi việc (BR-15, Q12): tạo, sửa / giao, kéo thả, xoá (Quản lý) và
// chuyển bước (Nhân viên) – 120 lần / 15 phút / TÀI KHOẢN, MỘT instance cho cả hai router, đếm MỌI
// kết quả (201 / 200 / 204 / 4xx kể cả 403 demo). Gắn sau requireAuth + requireRole, TRƯỚC validate.
// Giá trị CỐ ĐỊNH trong code (không đọc biến môi trường). Lưu trong bộ nhớ: khởi động lại API là
// reset (docs/api/README.md). NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ.

export const TASKS_WRITE_USER_LIMIT = 120;
const TEST_LIMIT = 1000;
export const TASKS_WRITE_MESSAGE = "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút";

export const tasksWriteLimitFor = (nodeEnv: string | undefined) =>
  ({
    windowMs: 15 * 60_000,
    limit: nodeEnv === "test" ? TEST_LIMIT : TASKS_WRITE_USER_LIMIT,
    message: TASKS_WRITE_MESSAGE,
  }) as const;

// Tiền tố riêng: không chung bộ đếm với các limiter khác (staff:user:, admin-people:user:…)
export const tasksWriteRateKey = (req: Request): string =>
  req.user ? tasksWriteKeyOf(req.user.id) : clientKey(req);

// Kho đếm CHUNG của Kanban và MCP (design mcp-server 3.8, BR-08): hai đường ghi việc (web và tool
// tao_viec / cap_nhat_viec) cộng vào cùng khoá `tasks:user:<id>`, nên chia chung 120 / 15 phút.
export const tasksWriteStore: Store = new MemoryStore();

export const tasksWriteKeyOf = (userId: number): string => `tasks:user:${userId}`;

// Tool ghi MCP gọi trước khi chạy: tăng bộ đếm ghi của tài khoản, false = đã vượt 120 / 15 phút.
// Dùng hằng TASKS_WRITE_USER_LIMIT (không nới theo NODE_ENV): chỉ tool ghi MCP mới gọi hàm này.
export const consumeTasksWrite = async (userId: number): Promise<boolean> => {
  const { totalHits } = await tasksWriteStore.increment(tasksWriteKeyOf(userId));
  return totalHits <= TASKS_WRITE_USER_LIMIT;
};

export const createTasksWriteLimiter = (
  limit: number = tasksWriteLimitFor(env.NODE_ENV).limit,
  store?: Store,
) =>
  createRateLimiter({
    ...tasksWriteLimitFor(env.NODE_ENV),
    limit,
    keyGenerator: tasksWriteRateKey,
    ...(store ? { store } : {}),
  });

export const tasksWriteLimiter = createTasksWriteLimiter(undefined, tasksWriteStore);
