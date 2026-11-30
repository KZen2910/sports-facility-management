import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { emailSet } from "../../lib/demoViewer";
import {
  CHAT_DEMO_RETENTION_HOURS,
  CHAT_INACTIVE_HOURS,
  CHAT_MAINTENANCE_CLOSE_BATCH,
  CHAT_MAINTENANCE_DELETE_BATCH,
  CHAT_MAINTENANCE_INTERVAL_MS,
  CHAT_RETENTION_DAYS,
  DAY_MS,
  HOUR_MS,
} from "./chat.config";
import { closeAndPublish } from "./chat.core";

// Job dọn dẹp chạy TRONG API (design live-chat 2.7), không dùng seed-cron: quy tắc 24 giờ / 90 ngày
// phải đúng ở mọi môi trường. Khởi động ở server.ts (không ở app.ts để test không tự chạy job).
// Nhiều instance chạy cùng lúc vẫn an toàn: mọi câu có điều kiện, kiểm lại sau FOR UPDATE.

export type MaintenanceResult = {
  inactiveClosed: number;
  deactivatedClosed: number;
  deleted: number;
  demoDeleted: number;
};

export const runChatMaintenance = async (
  now: Date = new Date(),
  { demoEmails = env.DEMO_READONLY_EMAILS }: { demoEmails?: readonly string[] } = {},
): Promise<MaintenanceResult> => {
  const staleBefore = new Date(now.getTime() - CHAT_INACTIVE_HOURS * HOUR_MS);
  const result: MaintenanceResult = {
    inactiveClosed: 0,
    deactivatedClosed: 0,
    deleted: 0,
    demoDeleted: 0,
  };

  // 1a. Tự kết thúc: 24 giờ không có tin chữ mới
  const stale = await prisma.chatConversation.findMany({
    where: { status: "OPEN", lastMessageAt: { lt: staleBefore } },
    orderBy: { id: "asc" },
    take: CHAT_MAINTENANCE_CLOSE_BATCH,
    select: { id: true },
  });
  for (const { id } of stale) {
    const r = await closeAndPublish(id, {
      reason: "INACTIVE",
      systemCode: "CLOSED_INACTIVE",
      closedById: null,
      now,
      guard: (locked) => locked.lastMessageAt.getTime() < staleBefore.getTime(),
    });
    if (r.kind === "closed") result.inactiveClosed++;
  }

  // 1b. Lưới an toàn cho ngừng khách: cuộc mở của khách is_active = 0
  const deactivated = await prisma.chatConversation.findMany({
    where: { status: "OPEN", customer: { isActive: false } },
    orderBy: { id: "asc" },
    take: CHAT_MAINTENANCE_CLOSE_BATCH,
    select: { id: true },
  });
  for (const { id } of deactivated) {
    const r = await closeAndPublish(id, {
      reason: "CUSTOMER_DEACTIVATED",
      systemCode: "CUSTOMER_DEACTIVATED",
      closedById: null,
      now,
    });
    if (r.kind === "closed") result.deactivatedClosed++;
  }

  // 2. Xoá hẳn cuộc đã kết thúc quá 90 ngày theo lô (tin xoá theo ON DELETE CASCADE)
  const deleteBefore = new Date(now.getTime() - CHAT_RETENTION_DAYS * DAY_MS);
  for (;;) {
    const affected = await prisma.$executeRaw`
      DELETE FROM chat_conversations
      WHERE status = 'CLOSED' AND closed_at < ${deleteBefore}
      LIMIT ${CHAT_MAINTENANCE_DELETE_BATCH}`;
    result.deleted += affected;
    if (affected < CHAT_MAINTENANCE_DELETE_BATCH) break;
  }

  // 3. Bản demo (BR-19): cuộc đã kết thúc quá 24 giờ của tài khoản trong DEMO_READONLY_EMAILS
  const demo = [...emailSet(demoEmails)];
  if (demo.length > 0) {
    const { count } = await prisma.chatConversation.deleteMany({
      where: {
        status: "CLOSED",
        closedAt: { lt: new Date(now.getTime() - CHAT_DEMO_RETENTION_HOURS * HOUR_MS) },
        customer: { email: { in: demo } },
      },
    });
    result.demoDeleted = count;
  }
  return result;
};

// Chặn chạy chồng: lượt đang chạy thì lượt kế bị bỏ qua
export const createExclusiveRunner = (run: () => Promise<unknown>) => {
  let running = false;
  return async (): Promise<boolean> => {
    if (running) return false;
    running = true;
    try {
      await run();
    } catch (err) {
      logger.warn(`[chat] job dọn dẹp lỗi: ${err instanceof Error ? err.name : "unknown"}`);
    } finally {
      running = false;
    }
    return true;
  };
};

// Gọi ở server.ts. setInterval có unref() để không giữ tiến trình sống.
export const startChatMaintenance = (
  intervalMs = CHAT_MAINTENANCE_INTERVAL_MS,
  run: () => Promise<unknown> = () => runChatMaintenance(),
) => {
  const tick = createExclusiveRunner(run);
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  return { stop: () => clearInterval(timer), tick };
};
