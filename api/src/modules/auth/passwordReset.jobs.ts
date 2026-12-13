import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { reportError } from "../../lib/errorReporter";
import { drain as drainEmail } from "../notifications/dispatcher";
import { requestResetCode } from "./passwordReset.service";

// Việc nền của POST /forgot-password (forgot-password-otp design 2.1, ADR-0031). Response 202 đã gửi
// TRƯỚC khi việc này chạy (setImmediate) nên response và thời gian phản hồi không phụ thuộc email có
// tồn tại hay không. Mọi lỗi được bắt và log: không bao giờ thành unhandled rejection, không thành 500.
// Log KHÔNG có email, KHÔNG có mã; chỉ result, reason, userId.

export const MAX_PENDING_RESET_JOBS = 100;

const inflight = new Set<Promise<void>>();

const logRequest = (fields: {
  result: "created" | "skipped";
  reason?: string;
  userId?: number;
}): void => {
  logger.info({ event: "passwordReset.request", ...fields }, "passwordReset.request");
};

const run = async (email: string): Promise<void> => {
  try {
    const outcome = await requestResetCode(email);
    logRequest(
      outcome.result === "created"
        ? { result: "created", userId: outcome.userId }
        : {
            result: "skipped",
            reason: outcome.reason,
            ...(outcome.userId === undefined ? {} : { userId: outcome.userId }),
          },
    );
  } catch (err) {
    // Chỉ tên lỗi (message có thể chứa dữ liệu); Sentry đã bỏ body request
    try {
      logger.error(
        {
          event: "passwordReset.request",
          result: "failed",
          causeName: err instanceof Error ? err.name : typeof err,
        },
        "passwordReset.request lỗi",
      );
      reportError(err);
    } catch {
      // bỏ qua: không còn chỗ nào an toàn để báo
    }
  }
};

// Đồng bộ, không ném lỗi. Đầy trần → bỏ việc, client vẫn nhận 202 (đã gửi trước).
export const scheduleCodeRequest = (email: string): void => {
  if (inflight.size >= MAX_PENDING_RESET_JOBS) {
    logger.warn(
      { event: "passwordReset.request", result: "skipped", reason: "queue_full" },
      "passwordReset.request",
    );
    return;
  }
  const job: Promise<void> = new Promise<void>((resolve) => {
    setImmediate(() => {
      void run(email).finally(resolve);
    });
  }).finally(() => {
    inflight.delete(job);
  });
  inflight.add(job);
};

// Chỉ dùng khi NODE_ENV=test (như drain() của email): chờ mọi việc nền xong rồi chờ hàng đợi email.
export const drainPasswordResetJobs = async (): Promise<void> => {
  if (env.NODE_ENV !== "test") throw new Error("drainPasswordResetJobs chỉ dùng khi NODE_ENV=test");
  while (inflight.size > 0) await Promise.all([...inflight]);
  await drainEmail();
};

export const pendingPasswordResetJobs = (): number => inflight.size;
