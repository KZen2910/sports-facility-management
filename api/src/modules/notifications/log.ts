import { logger } from "../../lib/logger";
import { maskEmail } from "../../lib/maskContact";
import type { EmailKind } from "./events";

// Log email (requirements BR-11, design 3.4): MỘT dòng cho kết quả cuối của mỗi email, thêm một dòng
// warn cho mỗi lần thử lỗi. Chỉ ghi loại, mã đơn / chuỗi / khách, kết quả, số lần thử, lý do bỏ qua,
// MÃ lỗi (err.code / responseCode) và địa chỉ ĐÃ CHE. KHÔNG ghi err.message (có thể chứa phản hồi
// SMTP kèm địa chỉ / dữ liệu xác thực), tiêu đề, nội dung thư, SMTP_PASS.
// Ghi qua logger pino (bước 14); msg giữ nguyên dòng "[email] ..." như trước.

export type SkipReason =
  | "disabled"
  | "demo_domain"
  | "recipient_limit"
  | "account_limit"
  | "global_limit"
  | "invalid_recipient"
  | "queue_full"
  // Một Quản lý đã có quá nhiều email trễ đang chờ (delayed.ts MAX_DELAYED_PER_OWNER)
  | "owner_limit"
  // Trần hẹn giờ do khách gây ra (delayed.ts MAX_DELAYED_CUSTOMER)
  | "customer_limit"
  | "not_found"
  // Email đổi lịch (admin-calendar-dnd 2.7): đã có lần dời mới hơn / đã hoàn tác về như ban đầu
  | "superseded"
  | "unchanged"
  // Email huỷ (ux-power 2.8): đơn đã được hoàn tác huỷ trong 30 giây
  | "undone"
  // Khách tắt nhóm email này ở Hồ sơ → Thông báo (account-tabs BR-14); không tính hạn mức
  | "opted_out";

// Lý do kèm theo dòng failed: timeout_unknown = hết 10 giây phía mình, thư có thể đã được giao nên
// không thử lại (at-most-once, BUG-01)
export type FailReason = "timeout_unknown";

export type EmailLogEntry = {
  kind: EmailKind;
  ref: string;
  to?: string | undefined;
} & (
  | { result: "sent"; attempts: number }
  | { result: "failed"; attempts: number; errorCode: string; reason?: FailReason | undefined }
  | { result: "skipped"; reason: SkipReason }
);

// Địa chỉ che ("c***@demo.local"), rồi bỏ mọi ký tự lạ (CR / LF, khoảng trắng, dấu phẩy…) để dòng
// log không bị chèn dòng giả từ địa chỉ không hợp lệ (TC-044).
export const maskRecipient = (to: string | undefined): string =>
  to === undefined ? "-" : maskEmail(to).replace(/[^\w.@*+-]/g, "?");

const LOG_PREFIX = "[email]";

export const formatEmailLog = (entry: EmailLogEntry): string => {
  const parts = [LOG_PREFIX, `kind=${entry.kind}`, `ref=${entry.ref}`, `result=${entry.result}`];
  if (entry.result === "skipped") parts.push(`reason=${entry.reason}`);
  else parts.push(`attempts=${entry.attempts}`);
  if (entry.result === "failed") {
    parts.push(`error=${entry.errorCode}`);
    if (entry.reason !== undefined) parts.push(`reason=${entry.reason}`);
  }
  parts.push(`to=${maskRecipient(entry.to)}`);
  return parts.join(" ");
};

// Dòng thông tin chung của module (vd. "Email đang tắt" lúc khởi động)
export const logInfo = (line: string): void => {
  logger.info(line);
};

// Bị chặn bởi hạn mức chống lạm dụng → warn (người vận hành cần thấy; địa chỉ vẫn che)
const LIMIT_REASONS: ReadonlySet<SkipReason> = new Set([
  "recipient_limit",
  "account_limit",
  "global_limit",
  "queue_full",
  "owner_limit",
  "customer_limit",
]);

// sent / skipped → info; failed và skipped do hạn mức → warn
export const logEmail = (entry: EmailLogEntry): void => {
  const line = formatEmailLog(entry);
  const warn =
    entry.result === "failed" || (entry.result === "skipped" && LIMIT_REASONS.has(entry.reason));
  if (warn) logger.warn(line);
  else logger.info(line);
};

// Chạm hạn mức tổng của cả hệ thống (recipientGuard gọi tối đa 1 lần / giờ): báo người vận hành.
// KHÔNG có địa chỉ / tài khoản nào trong dòng log.
export const logGlobalLimitReached = (limit: number): void => {
  logger.warn(
    `${LOG_PREFIX} global_limit reached limit=${limit}/24h: email tiếp theo bị bỏ qua ` +
      "(skipped reason=global_limit) tới khi cửa sổ 24 giờ trôi qua – xem EMAIL_DAILY_LIMIT",
  );
};

// Mỗi lần thử lỗi (trước khi biết kết quả cuối)
export const logAttemptFailed = (entry: {
  kind: EmailKind;
  ref: string;
  to: string;
  attempt: number;
  errorCode: string;
  retryInMs: number | null;
}): void => {
  const retry = entry.retryInMs === null ? "none" : `${Math.round(entry.retryInMs / 1000)}s`;
  logger.warn(
    `${LOG_PREFIX} kind=${entry.kind} ref=${entry.ref} attempt=${entry.attempt} ` +
      `error=${entry.errorCode} retry_in=${retry} to=${maskRecipient(entry.to)}`,
  );
};

// Mã lỗi an toàn để log: responseCode SMTP (số) hoặc err.code (chữ in hoa / số / _). Không lấy
// message. Giá trị lạ (không phải mã) → "UNKNOWN".
export const errorCodeOf = (err: unknown): string => {
  if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    const responseCode = rec["responseCode"];
    if (typeof responseCode === "number" && Number.isInteger(responseCode)) {
      return String(responseCode);
    }
    const code = rec["code"];
    if (typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code)) return code;
  }
  return "UNKNOWN";
};
