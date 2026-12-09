import { scheduleDelayed } from "./delayed";
import { enqueue } from "./dispatcher";
import { type NotificationEvent, refOf } from "./events";
import { logger } from "../../lib/logger";
import { errorCodeOf, logEmail } from "./log";

export type { NotificationEvent } from "./events";

// API công khai cho các service ghi đơn (design email 2.3, ADR-0014).
//
// QUY TẮC GỌI: chỉ gọi SAU khi transaction / câu UPDATE đã commit – NGOÀI callback
// prisma.$transaction và SAU withDeadlockRetry – và chỉ trên nhánh thành công. Gọi trong
// transaction thì: deadlock thử lại → 2 email; rollback (409 / 422) → email cho đơn không tồn tại.
//
// Đồng bộ, KHÔNG await, KHÔNG ném lỗi: chỉ đưa việc vào hàng đợi trong bộ nhớ; đọc DB và gọi SMTP
// chạy nền sau khi response đã gửi. Chữ ký này là ranh giới ổn định: nâng lên outbox (ADR-0014)
// chỉ đổi phần ruột.
export const notify = (event: NotificationEvent): void => {
  try {
    enqueue(event);
  } catch (err) {
    // Không bao giờ để lỗi email làm hỏng đặt / huỷ (BR-04) – kể cả khi chính việc ghi log lỗi
    try {
      logger.warn(
        `[email] kind=${event.kind} ref=${refOf(event)} result=failed attempts=0 error=${errorCodeOf(err)} to=-`,
      );
    } catch {
      // bỏ qua
    }
  }
};

// Như notify nhưng hẹn giờ (design admin-calendar-dnd 2.7): email "đã đổi lịch" gửi ~45 giây sau lần
// dời để gộp nhiều lần dời / không gửi khi đã hoàn tác. Hẹn giờ chỉ là "nhắc kiểm tra": quyết định
// gửi hay bỏ đọc từ DB lúc chạy (email.load.ts). Đồng bộ, không ném lỗi; tối đa MAX_DELAYED hẹn giờ
// đang chờ cho cả tiến trình và MAX_DELAYED_PER_OWNER cho mỗi Quản lý; hẹn mới cùng đơn thay hẹn cũ;
// đầy → log warn `skipped reason=queue_full | owner_limit`. Mất hẹn giờ khi API khởi động lại: chấp nhận
// như ADR-0014.
export const notifyAfter = (
  event: NotificationEvent,
  delayMs: number,
  // owner: tài khoản gây ra việc (hạn mức riêng). onFull (TL-5, ux-power): hàng đợi đầy
  // (`queue_full` / `owner_limit` / `customer_limit`; fromCustomer: hẹn do khách gây ra, có trần chung riêng) thì "skip" (mặc định, như email đổi lịch: bỏ thư) hay "sendNow"
  // (gửi ngay – thư huỷ luôn phải tới khách) kèm log warn.
  opts: { owner?: number; fromCustomer?: boolean; onFull?: "skip" | "sendNow" } = {},
): void => {
  try {
    const result = scheduleDelayed(() => notify(event), delayMs, {
      key: `${event.kind}:${refOf(event)}`,
      ...(opts.owner === undefined ? {} : { owner: opts.owner }),
      ...(opts.fromCustomer ? { fromCustomer: true } : {}),
    });
    if (result !== "scheduled") {
      if (opts.onFull === "sendNow") {
        logger.warn(
          `[email] kind=${event.kind} ref=${refOf(event)} hàng đợi hẹn giờ đầy (${result}), gửi ngay`,
        );
        notify(event);
      } else {
        logEmail({ kind: event.kind, ref: refOf(event), result: "skipped", reason: result });
      }
    }
  } catch (err) {
    // Không bao giờ để lỗi email làm hỏng thao tác dời (BR-04) – kể cả khi chính việc ghi log lỗi
    try {
      logger.warn(
        `[email] kind=${event.kind} ref=${refOf(event)} result=failed attempts=0 error=${errorCodeOf(err)} to=-`,
      );
    } catch {
      // bỏ qua
    }
  }
};
