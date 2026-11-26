import { serverBusy } from "./errors";
import { logger } from "./logger";
import { isDeadlock } from "./prismaErrors";

// Lưới an toàn cho deadlock (design pricing 2.12, ADR-0005). Thứ tự khoá chung và xoá theo khoá
// chính mới là lời giải; hàm này chỉ che trường hợp InnoDB vẫn chọn transaction của mình làm nạn
// nhân (MySQL 1213 / Prisma P2034). `run` phải mở `prisma.$transaction` MỚI mỗi lần gọi: thử lại
// cả transaction từ câu khoá, không thử lại từng câu. Không thử lại AppError, 1205 hay lỗi khác.

export const DEFAULT_MAX_ATTEMPTS = 3;
const MIN_DELAY_MS = 20;
const MAX_DELAY_MS = 80;

// Bộ đếm số lần đã phải thử lại kể từ lần reset. CHỈ phục vụ test đồng thời (design 2.12: kỳ vọng
// 0 lần thử lại); code chạy thật không đọc giá trị này.
let retryCount = 0;
export const getDeadlockRetryCount = (): number => retryCount;
export const resetDeadlockRetryCount = (): void => {
  retryCount = 0;
};

const randomDelay = () =>
  new Promise<void>((resolve) =>
    setTimeout(resolve, MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS))),
  );

export type DeadlockRetryOptions = {
  // Tên thao tác ghi vào log cảnh báo (ví dụ "pricing.saveDay"); không ghi body / tham số
  label: string;
  // Tổng số lần chạy, gồm lần đầu (mặc định 3)
  maxAttempts?: number;
};

export const withDeadlockRetry = async <T>(
  run: () => Promise<T>,
  { label, maxAttempts = DEFAULT_MAX_ATTEMPTS }: DeadlockRetryOptions,
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (!isDeadlock(err)) throw err;
      if (attempt >= maxAttempts) {
        logger.warn(`[deadlock] ${label}: hết ${maxAttempts} lần thử, trả 503 SERVER_BUSY`);
        throw serverBusy();
      }
      retryCount++;
      // Chỉ ghi tên thao tác và lần thử, không ghi body / tham số truy vấn
      logger.warn(`[deadlock] ${label}: thử lại lần ${attempt + 1}/${maxAttempts}`);
      await randomDelay();
    }
  }
};
