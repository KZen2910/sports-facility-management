import { logger } from "../logger";
import { prisma } from "../prisma";

// Job dọn bảng sessions (account-tabs design 9.4.9, BR-18): xoá phiên hết hạn / bị thu hồi quá 30 ngày,
// theo lô 1000 dòng. Không chạm phiên còn hiệu lực; DELETE không khoá users. Log số dòng, không log id.
export const SESSION_MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 60_000;
export const SESSION_PURGE_BATCH = 1000;

export const runSessionMaintenance = async (): Promise<number> => {
  let total = 0;
  for (;;) {
    // Hai câu riêng để mỗi câu dùng đúng một index (expires_at / revoked_at)
    const expired = await prisma.$executeRaw`
      DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY
      LIMIT ${SESSION_PURGE_BATCH}`;
    const revoked = await prisma.$executeRaw`
      DELETE FROM sessions WHERE revoked_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY
      LIMIT ${SESSION_PURGE_BATCH}`;
    total += expired + revoked;
    if (expired < SESSION_PURGE_BATCH && revoked < SESSION_PURGE_BATCH) break;
  }
  if (total > 0)
    logger.info({ event: "sessions.maintenance", deleted: total }, "sessions.maintenance");
  return total;
};

// Gọi ở server.ts (chỉ 1 instance). Test không chạy (NODE_ENV=test) để không đụng DB test.
export const startSessionMaintenance = (
  run: () => Promise<unknown> = runSessionMaintenance,
  intervalMs = SESSION_MAINTENANCE_INTERVAL_MS,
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
        { event: "sessions.maintenance", causeName: err instanceof Error ? err.name : "unknown" },
        "sessions.maintenance lỗi",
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
