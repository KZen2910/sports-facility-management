import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import type { TaskChange } from "../tasks/tasks.notify";
import { runInBackground } from "./dispatcher";
import { buildTaskContent } from "./inApp.content";
import { errorCodeOf } from "./log";
import { toNotificationDto } from "./notifications.view";

// Thông báo cho việc (design 2.7, ADR-0042): chỉ kênh trong web. Gọi SAU withTaskBoardLock (đã
// commit), chỉ trên nhánh thành công. Đồng bộ, KHÔNG ném lỗi, chạy nền như notify(). Dòng lưu
// `task_id` (để ẩn khi việc đổi người / bị xoá, 2.5), `venue_id = NULL`, `href = /staff/tasks`.

const createForTask = async (change: TaskChange): Promise<void> => {
  const ref = `task:${change.taskId}`;
  try {
    // Người nhận phải còn hoạt động (đọc lại lúc tạo)
    const user = await prisma.user.findFirst({
      where: { id: change.recipientId, isActive: true },
      select: { id: true, tokenVersion: true },
    });
    if (!user) {
      logger.info(`[inapp] kind=${change.type} ref=${ref} result=created count=0`);
      return;
    }
    const content = buildTaskContent({
      type: change.type,
      taskId: change.taskId,
      title: change.title,
      dueAt: change.dueAt,
    });
    const row = await prisma.notification.create({
      data: {
        userId: user.id,
        type: content.type,
        title: content.title,
        body: content.body,
        href: content.href,
        ref,
        taskId: change.taskId,
      },
    });
    const dto = toNotificationDto(row);
    for (const client of hub.clientsOf(user.id)) {
      if (client.tokenVersion === user.tokenVersion) {
        hub.sendTo(client, { event: "notification", data: dto });
      }
    }
    logger.info(`[inapp] kind=${change.type} ref=${ref} result=created count=1`);
  } catch (err) {
    try {
      logger.warn(
        `[inapp] kind=${change.type} ref=${ref} result=failed count=0 error=${errorCodeOf(err)}`,
      );
    } catch {
      // bỏ qua
    }
  }
};

export const notifyTask = (change: TaskChange | null): void => {
  if (change === null) return;
  try {
    const queued = runInBackground(() => createForTask(change));
    if (!queued) {
      logger.warn(
        `[inapp] kind=${change.type} ref=task:${change.taskId} result=failed reason=queue_full`,
      );
    }
  } catch {
    // không bao giờ để lỗi thông báo làm hỏng thao tác giao việc
  }
};
