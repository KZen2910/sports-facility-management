import { errorCodeOf } from "./log";
import type { MailTransport, OutgoingMail } from "./mailer";
import { wait } from "./wait";

// Gửi có thử lại (requirements BR-04, design 3 `retry.ts`, 2.2, Q-QA-07, BUG-01):
// - Mỗi lần gửi chờ tối đa 10 giây (Promise.race với timer riêng – lưới an toàn ngoài các timeout
//   5 / 5 / 8 giây của Nodemailer). Hết giờ → mã ETIMEOUT_LOCAL và KHÔNG thử lại: lần gửi đó không
//   bị huỷ, có thể vẫn giao được thư → kết quả không rõ, thử lại có thể ra 2 thư (BUG-01). Chọn
//   "tối đa 1 lần" (at-most-once): log failed reason=timeout_unknown.
// - Lỗi tạm thời Nodemailer tự báo (ECONNECTION, ETIMEDOUT, 4xx…) thử lại sau 30 giây, rồi sau
//   2 phút (tối đa 3 lần gửi).
// - Lỗi vĩnh viễn không thử lại: SMTP 5xx, EENVELOPE (địa chỉ bị từ chối), EAUTH (sai tài khoản
//   SMTP – không tự hết, thử nhiều dễ bị nhà cung cấp khoá). Lỗi không có code lẫn responseCode →
//   tạm thời.
// Cùng một `mail` (cùng Message-ID) cho mọi lần thử.

export const RETRY_DELAYS_MS: readonly number[] = [30_000, 120_000];
export const SEND_TIMEOUT_MS = 10_000;
export const LOCAL_TIMEOUT_CODE = "ETIMEOUT_LOCAL";

class LocalTimeout extends Error {
  readonly code = LOCAL_TIMEOUT_CODE;
}

const PERMANENT_CODES = new Set(["EENVELOPE", "EAUTH"]);

export const isPermanentError = (err: unknown): boolean => {
  if (typeof err !== "object" || err === null) return false;
  const rec = err as Record<string, unknown>;
  const responseCode = rec["responseCode"];
  if (typeof responseCode === "number" && responseCode >= 500 && responseCode <= 599) return true;
  const code = rec["code"];
  return typeof code === "string" && PERMANENT_CODES.has(code);
};

// Lỗi mà thư có thể ĐÃ được giao (không biết chắc): không thử lại
export const isOutcomeUnknown = (err: unknown): boolean => err instanceof LocalTimeout;

export type SendResult =
  | { ok: true; attempts: number }
  | { ok: false; attempts: number; errorCode: string; outcomeUnknown: boolean };

export type RetryOptions = {
  delays?: readonly number[];
  timeoutMs?: number;
  // Gọi sau mỗi lần thử lỗi; retryInMs = null khi không thử lại nữa
  onAttemptFailed?: (info: {
    attempt: number;
    errorCode: string;
    retryInMs: number | null;
  }) => void;
};

// Một lần gửi, tối đa timeoutMs. transport.send có thể ném ĐỒNG BỘ → bọc trong promise.
const sendOnce = async (
  transport: MailTransport,
  mail: OutgoingMail,
  timeoutMs: number,
): Promise<void> => {
  const timer = wait(timeoutMs);
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        try {
          transport.send(mail).then(resolve, reject);
        } catch (err) {
          reject(err);
        }
      }),
      timer.promise.then(() => {
        throw new LocalTimeout("Hết thời gian gửi email");
      }),
    ]);
  } finally {
    timer.cancel();
  }
};

export const sendWithRetry = async (
  transport: MailTransport,
  mail: OutgoingMail,
  { delays = RETRY_DELAYS_MS, timeoutMs = SEND_TIMEOUT_MS, onAttemptFailed }: RetryOptions = {},
): Promise<SendResult> => {
  for (let attempt = 1; ; attempt++) {
    try {
      await sendOnce(transport, mail, timeoutMs);
      return { ok: true, attempts: attempt };
    } catch (err) {
      const errorCode = errorCodeOf(err);
      const outcomeUnknown = isOutcomeUnknown(err);
      const delay = isPermanentError(err) || outcomeUnknown ? undefined : delays[attempt - 1];
      onAttemptFailed?.({ attempt, errorCode, retryInMs: delay ?? null });
      if (delay === undefined) return { ok: false, attempts: attempt, errorCode, outcomeUnknown };
      await wait(delay).promise;
    }
  }
};
