import nodemailer from "nodemailer";
import type { Env } from "../../config/envSchema";
import { logInfo } from "./log";

// Transport gửi thư (design email 3 `mailer.ts`, BR-10). Tạo MỘT lần khi khởi động:
//   NODE_ENV=test    → MemoryTransport (mảng outbox, KHÔNG mở mạng, không đọc SMTP_HOST – AC-05.4)
//   thiếu SMTP_HOST  → null: email tắt, log 1 dòng lúc khởi động (AC-05.3), notify() không làm gì
//   còn lại          → Nodemailer SMTP, timeout kết nối / chào / socket 5 / 5 / 8 giây (nhỏ hơn timeout
//                      tổng 10 giây của retry.ts – BUG-01), không pool; production bắt buộc TLS ≥ 1.2

// Thư đã dựng xong. `to` CHỈ là chuỗi địa chỉ (không tên hiển thị), không cc / bcc / replyTo (BR-05,
// BR-09); `subject` chỉ chữ cố định + số (BR-07).
// Ảnh đính kèm inline (CID), vd. mã QR check-in (ADR-0015)
export type MailAttachment = {
  filename: string;
  content: Buffer;
  cid: string;
  contentType: string;
};

export type OutgoingMail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  messageId: string;
  attachments?: MailAttachment[];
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

// Timeout từng giai đoạn của Nodemailer. Đều nhỏ hơn SEND_TIMEOUT_MS (10 giây, retry.ts) để lỗi
// thường do Nodemailer tự báo (ETIMEDOUT / ECONNECTION – chắc chắn chưa giao, được thử lại); timeout
// tổng phía mình chỉ là lưới an toàn (kết quả không rõ, không thử lại).
export const SMTP_CONNECTION_TIMEOUT_MS = 5_000;
export const SMTP_GREETING_TIMEOUT_MS = 5_000;
export const SMTP_SOCKET_TIMEOUT_MS = 8_000;
export const SMTP_MIN_TLS_VERSION = "TLSv1.2";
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
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    pool: false,
    // Production (M-1): SMTP_SECURE=false (cổng 587) thì BẮT BUỘC STARTTLS – máy chủ không hỗ trợ /
    // bị hạ cấp thì lỗi, không gửi tài khoản + thư dạng rõ; TLS tối thiểu 1.2. Không bao giờ tắt
    // kiểm chứng chỉ (rejectUnauthorized giữ mặc định true). Dev (Mailpit) không TLS.
    ...(env.NODE_ENV === "production"
      ? { requireTLS: !env.SMTP_SECURE, tls: { minVersion: SMTP_MIN_TLS_VERSION } }
      : {}),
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
        ...(mail.attachments && mail.attachments.length > 0
          ? {
              attachments: mail.attachments.map((a) => ({
                filename: a.filename,
                content: a.content,
                cid: a.cid,
                contentType: a.contentType,
                contentDisposition: "inline" as const,
              })),
            }
          : {}),
      });
    },
  };
};
