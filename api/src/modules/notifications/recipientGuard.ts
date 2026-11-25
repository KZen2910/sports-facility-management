import type { SkipReason } from "./log";

// Kiểm người nhận trước khi gửi (requirements BR-12, design 3 `recipientGuard.ts`):
//   (c) định dạng: một địa chỉ đơn giản, KHÔNG CR / LF / khoảng trắng / dấu phẩy / <> → nếu sai
//       `invalid_recipient` (users.email bị sửa tay trong DB không thể thành nhiều người nhận / header)
//   (a) NODE_ENV=production và tên miền (sau "@" cuối, chữ thường) BẰNG demo.local hoặc kết thúc
//       bằng ".demo.local" → `demo_domain` [Q6, Q-QA-09]. demo.local@gmail.com, a@demo.local.evil.com
//       vẫn gửi.
//   (b) tối đa 20 email / người nhận / 24 giờ, cửa sổ trượt, khoá = email chữ thường [Q9, Q-QA-10].
//       Mỗi việc VƯỢT guard tính đúng 1 lần (dù kết quả cuối là sent hay failed, thử lại không tính
//       thêm); việc bị skipped không tính. Đếm trong bộ nhớ (TL-2): đặt lại khi API khởi động lại.

export const RECIPIENT_LIMIT = 20;
export const RECIPIENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEMO_DOMAIN = "demo.local";
// Quét dọn toàn bộ Map khi số địa chỉ vượt ngưỡng (để bộ nhớ không phình với rất nhiều người nhận)
const SWEEP_THRESHOLD = 5_000;

const SIMPLE_EMAIL = /^[^\s@,;:<>()[\]\\"']+@[^\s@,;:<>()[\]\\"']+\.[^\s@,;:<>()[\]\\"']+$/;

export const isValidRecipient = (email: string): boolean =>
  !/[\r\n]/.test(email) && SIMPLE_EMAIL.test(email);

export const isDemoDomain = (email: string): boolean => {
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return domain === DEMO_DOMAIN || domain.endsWith(`.${DEMO_DOMAIN}`);
};

export type GuardVerdict = { ok: true } | { ok: false; reason: SkipReason };

export type RecipientGuard = {
  // Kiểm và, nếu cho qua, tính luôn 1 lần vào hạn mức
  admit(email: string): GuardVerdict;
  reset(): void;
};

export const createRecipientGuard = (opts: {
  nodeEnv: string;
  limit?: number;
  windowMs?: number;
  now?: () => number;
}): RecipientGuard => {
  const limit = opts.limit ?? RECIPIENT_LIMIT;
  const windowMs = opts.windowMs ?? RECIPIENT_WINDOW_MS;
  const now = opts.now ?? Date.now;
  const sent = new Map<string, number[]>();

  const recent = (key: string, at: number): number[] => {
    const kept = (sent.get(key) ?? []).filter((t) => at - t < windowMs);
    if (kept.length === 0) sent.delete(key);
    else sent.set(key, kept);
    return kept;
  };

  const sweep = (at: number) => {
    if (sent.size <= SWEEP_THRESHOLD) return;
    for (const key of [...sent.keys()]) recent(key, at);
  };

  return {
    admit(email) {
      if (!isValidRecipient(email)) return { ok: false, reason: "invalid_recipient" };
      if (opts.nodeEnv === "production" && isDemoDomain(email)) {
        return { ok: false, reason: "demo_domain" };
      }
      const at = now();
      sweep(at);
      const key = email.toLowerCase();
      const times = recent(key, at);
      if (times.length >= limit) return { ok: false, reason: "recipient_limit" };
      sent.set(key, [...times, at]);
      return { ok: true };
    },
    reset() {
      sent.clear();
    },
  };
};
