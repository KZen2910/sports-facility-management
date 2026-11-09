import { AppError } from "./errors";
import { isDeadlock } from "./prismaErrors";

// Lưới an toàn cho deadlock (design pricing 2.12, ADR-0005). Thứ tự khoá chung và xoá theo khoá
// chính mới là lời giải; hàm này chỉ che trường hợp InnoDB vẫn chọn transaction của mình làm nạn
// nhân (MySQL 1213 / Prisma P2034). `run` phải mở `prisma.$transaction` MỚI mỗi lần gọi: thử lại
// cả transaction từ câu khoá, không thử lại từng câu. Không thử lại AppError, 1205 hay lỗi khác.

export const DEFAULT_MAX_ATTEMPTS = 3;
const MIN_DELAY_MS = 20;
const MAX_DELAY_MS = 80;

export const serverBusy = () =>
  new AppError(503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại");

// Số lần đã phải thử lại kể từ lần reset (test đồng thời kỳ vọng 0, design 2.12).
let retryCount = 0;
export const getDeadlockRetryCount = (): number => retryCount;
export const resetDeadlockRetryCount = (): void => {
  retryCount = 0;
};

const randomDelay = () =>
  new Promise<void>((resolve) =>
    setTimeout(resolve, MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS))),
  );

export const withDeadlockRetry = async <T>(
  run: () => Promise<T>,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  label = "transaction",
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (!isDeadlock(err)) throw err;
      if (attempt >= maxAttempts) {
        console.warn(`[deadlock] ${label}: hết ${maxAttempts} lần thử, trả 503 SERVER_BUSY`);
        throw serverBusy();
      }
      retryCount++;
      // Chỉ ghi tên thao tác và lần thử, không ghi body / tham số truy vấn
      console.warn(`[deadlock] ${label}: thử lại lần ${attempt + 1}/${maxAttempts}`);
      await randomDelay();
    }
  }
};
