import { enqueue } from "./dispatcher";
import { type NotificationEvent, refOf } from "./events";
import { logger } from "../../lib/logger";
import { errorCodeOf } from "./log";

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
