import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";

// Job dọn bảng password_reset_codes (forgot-password-otp design 3, BR-03): xoá dòng tạo quá 24 giờ, theo
// lô 1000. Luật giới hạn là 5 mã / 1 giờ (đếm cả mã đã dùng hoặc đã huỷ); dòng vẫn được giữ 24 giờ để
// điều tra sự cố. Một dòng nằm trong DB tối đa ~24 giờ 30 phút. Log số dòng, không log id hay mã.
export const PASSWORD_RESET_MAINTENANCE_INTERVAL_MS = 30 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 60_000;
export const PASSWORD_RESET_PURGE_BATCH = 1000;

export const runPasswordResetMaintenance = async (): Promise<number> => {
  let total = 0;
  for (;;) {
    const deleted = await prisma.$executeRaw`
      DELETE FROM password_reset_codes WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL 24 HOUR
      LIMIT ${PASSWORD_RESET_PURGE_BATCH}`;
    total += deleted;
    if (deleted < PASSWORD_RESET_PURGE_BATCH) break;
  }
  if (total > 0) {
    logger.info(
      { event: "passwordReset.maintenance", deleted: total },
      "passwordReset.maintenance",
    );
  }
  return total;
};

// Gọi ở server.ts (chỉ 1 instance). Test không chạy (NODE_ENV=test) để không đụng DB test.
export const startPasswordResetMaintenance = (
  run: () => Promise<unknown> = runPasswordResetMaintenance,
  intervalMs = PASSWORD_RESET_MAINTENANCE_INTERVAL_MS,
  firstRunDelayMs: number | null = FIRST_RUN_DELAY_MS,
) => {
  let running = false;
  const tick = async () => {
    if (running) return false;
    running = true;
    try {
      await run();
    } catch (err) {
      logger.warn(
        {
          event: "passwordReset.maintenance",
          causeName: err instanceof Error ? err.name : "unknown",
        },
        "passwordReset.maintenance lỗi",
      );
    } finally {
      running = false;
    }
    return true;
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  const first =
    firstRunDelayMs === null ? null : setTimeout(() => void tick(), firstRunDelayMs).unref();
  return {
    stop: () => {
      clearInterval(timer);
      if (first) clearTimeout(first);
    },
    tick,
  };
};
