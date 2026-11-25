import nodemailer from "nodemailer";
import type { Env } from "../../config/envSchema";
import { logInfo } from "./log";

// Transport gửi thư (design email 3 `mailer.ts`, BR-10). Tạo MỘT lần khi khởi động:
//   NODE_ENV=test    → MemoryTransport (mảng outbox, KHÔNG mở mạng, không đọc SMTP_HOST – AC-05.4)
//   thiếu SMTP_HOST  → null: email tắt, log 1 dòng lúc khởi động (AC-05.3), notify() không làm gì
//   còn lại          → Nodemailer SMTP, timeout 10 giây mỗi giai đoạn, không pool

// Thư đã dựng xong. `to` CHỈ là chuỗi địa chỉ (không tên hiển thị), không cc / bcc / replyTo (BR-05,
// BR-09); `subject` chỉ chữ cố định + số (BR-07).
export type OutgoingMail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  messageId: string;
};

export interface MailTransport {
  send(mail: OutgoingMail): Promise<void>;
}

// Hành vi ép cho test (design mục 8): ném lỗi đồng bộ, reject, treo… Trả về / resolve bình thường
// → thư được ghi vào outbox.
export type MemoryBehavior = (mail: OutgoingMail, attempt: number) => Promise<void> | void;

export class MemoryTransport implements MailTransport {
  readonly outbox: OutgoingMail[] = [];
  // Mọi lần gọi send (kể cả lần lỗi), để test đếm số lần thử
  readonly calls: OutgoingMail[] = [];
  behavior: MemoryBehavior | null = null;

  send(mail: OutgoingMail): Promise<void> {
    this.calls.push(mail);
    const behavior = this.behavior;
    if (!behavior) {
      this.outbox.push(mail);
      return Promise.resolve();
    }
    // Có thể ném ĐỒNG BỘ (không qua promise) – đúng ca test TC-052
    const result = behavior(mail, this.calls.length);
    return Promise.resolve(result).then(() => {
      this.outbox.push(mail);
    });
  }

  reset(): void {
    this.outbox.length = 0;
    this.calls.length = 0;
    this.behavior = null;
  }
}

type MailerEnv = Pick<
  Env,
  "NODE_ENV" | "SMTP_HOST" | "SMTP_PORT" | "SMTP_SECURE" | "SMTP_USER" | "SMTP_PASS"
>;

export const SMTP_TIMEOUT_MS = 10_000;
export const EMAIL_DISABLED_MESSAGE = "Email đang tắt (thiếu SMTP_HOST)";

export type MailerDeps = {
  createTransport?: typeof nodemailer.createTransport;
  log?: (line: string) => void;
};

export const createMailer = (env: MailerEnv, deps: MailerDeps = {}): MailTransport | null => {
  if (env.NODE_ENV === "test") return new MemoryTransport();
  if (env.SMTP_HOST === undefined) {
    (deps.log ?? logInfo)(EMAIL_DISABLED_MESSAGE);
    return null;
  }
  const createTransport = deps.createTransport ?? nodemailer.createTransport;
  const transporter = createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    // Cặp USER / PASS đã kiểm ở envSchema: có cả hai hoặc không có
    ...(env.SMTP_USER !== undefined && env.SMTP_PASS !== undefined
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
      : {}),
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    pool: false,
    // Thư chỉ có HTML / text tự dựng: cấm Nodemailer đọc file / tải URL nếu sau này lỡ truyền vào
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    send: async (mail) => {
      await transporter.sendMail({
        from: mail.from,
        to: mail.to,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        messageId: mail.messageId,
      });
    },
  };
};
