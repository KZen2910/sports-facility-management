import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { NOTIFICATION_RETENTION_DAYS } from "./notifications.config";

// Job dọn bảng notifications (design notification-center 2.9, BR-07): xoá dòng tạo quá 30 ngày theo lô
// 1000, lặp đến hết. Câu đọc đã tự lọc dòng quá 30 ngày nên dòng cũ không hiện kể cả khi job chưa chạy
// tới. Cùng khung với passwordReset.maintenance.ts. Log số dòng, không log id hay nội dung.
export const NOTIFICATIONS_MAINTENANCE_INTERVAL_MS = 30 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 60_000;
export const NOTIFICATIONS_PURGE_BATCH = 1000;

export const runNotificationsMaintenance = async (): Promise<number> => {
  let total = 0;
  for (;;) {
    const deleted = await prisma.$executeRaw`
      DELETE FROM notifications
      WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL ${NOTIFICATION_RETENTION_DAYS} DAY
      LIMIT ${NOTIFICATIONS_PURGE_BATCH}`;
    total += deleted;
    if (deleted < NOTIFICATIONS_PURGE_BATCH) break;
  }
  if (total > 0) {
    logger.info(
      { event: "notifications.maintenance", deleted: total },
      "notifications.maintenance",
    );
  }
  return total;
};

// Gọi ở server.ts (chỉ 1 instance). Test không chạy (NODE_ENV=test) để không đụng DB test.
export const startNotificationsMaintenance = (
  run: () => Promise<unknown> = runNotificationsMaintenance,
  intervalMs = NOTIFICATIONS_MAINTENANCE_INTERVAL_MS,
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
          event: "notifications.maintenance",
          causeName: err instanceof Error ? err.name : "unknown",
        },
        "notifications.maintenance lỗi",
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
