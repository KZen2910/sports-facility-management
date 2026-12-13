import type { MailQuota } from "./events";
import { type SkipReason, logGlobalLimitReached } from "./log";

// Kiểm người nhận trước khi gửi (requirements BR-12, design 3 `recipientGuard.ts`):
//   (c) định dạng: một địa chỉ đơn giản, KHÔNG CR / LF / khoảng trắng / dấu phẩy / <> → nếu sai
//       `invalid_recipient` (users.email bị sửa tay trong DB không thể thành nhiều người nhận / header)
//   (a) NODE_ENV=production và tên miền (sau "@" cuối, chữ thường) BẰNG demo.local hoặc kết thúc
//       bằng ".demo.local" → `demo_domain` [Q6, Q-QA-09]. demo.local@gmail.com, a@demo.local.evil.com
//       vẫn gửi.
//   (b) tối đa 20 email / người nhận / 24 giờ, cửa sổ trượt [Q9, Q-QA-10]. Khoá đếm = địa chỉ đã
//       chuẩn hoá (recipientKey, M-2): chữ thường, bỏ "+tag"; gmail.com / googlemail.com bỏ thêm dấu
//       chấm ở phần trước "@" – a.n+x@googlemail.com và an@gmail.com là MỘT hộp thư nên chung hạn
//       mức. Chỉ dùng để đếm: thư vẫn gửi tới đúng địa chỉ gốc.
//   (e) tối đa 10 email / TÀI KHOẢN chủ đơn (userId) / 24 giờ, cửa sổ trượt → `account_limit`
//       (M-2 bổ sung): một tài khoản không chiếm được phần lớn hạn mức tổng (d). Kiểm sau (b).
//   (d) tối đa EMAIL_DAILY_LIMIT (mặc định 200) email / 24 giờ cho CẢ hệ thống, cửa sổ trượt (M-2)
//       → `global_limit`. Kiểm sau cùng: việc bị recipient_limit / account_limit không tính vào
//       tổng. Đánh đổi đã chấp nhận: kẻ xấu dùng NHIỀU tài khoản vẫn có thể làm cạn hạn mức tổng
//       và thư của khách thật bị bỏ qua (giữ hạn mức / uy tín nhà cung cấp SMTP quan trọng hơn);
//       khi chạm hạn mức tổng, log warn tối đa 1 dòng / giờ để người vận hành biết.
//   Thư do QUẢN LÝ gây ra (sự kiện 5, 6, 7, 8 – `source.quota = "admin"`): chỉ kiểm (c) và (a); KHÔNG bị
//   chặn và KHÔNG được tính vào (b), (e), (d) – khách không tự kích hoạt được, nên kẻ xấu không tiêu
//   hộ được "ngân sách" này (quyết định PM 2026-11-26).
//   Thư BẢO MẬT (OTP đặt lại mật khẩu, báo đã đổi mật khẩu – `quota = "security"`, ADR-0031): kiểm (c),
//   (a) và (d); KHÔNG kiểm và KHÔNG tính (b), (e). Hạn mức riêng nằm ở nguồn (5 mã / tài khoản / 24 giờ).
//       Mỗi việc VƯỢT guard tính đúng 1 lần ở cả (b), (e) và (d) (dù kết quả cuối là sent hay failed, thử
//       lại không tính thêm); việc bị skipped không tính. Đếm trong bộ nhớ (TL-2): đặt lại khi API
//       khởi động lại.

export const RECIPIENT_LIMIT = 20;
export const RECIPIENT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const GLOBAL_DAILY_LIMIT = 200;
export const ACCOUNT_LIMIT = 10;
// Báo người vận hành khi chạm hạn mức tổng: tối đa 1 dòng / giờ
export const GLOBAL_LIMIT_WARN_INTERVAL_MS = 60 * 60 * 1000;
const DEMO_DOMAIN = "demo.local";
// Nhà cung cấp bỏ qua dấu chấm ở phần trước "@" (an.nguyen = annguyen); googlemail.com = gmail.com
const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);
// Quét dọn toàn bộ Map khi số địa chỉ vượt ngưỡng (để bộ nhớ không phình với rất nhiều người nhận)
const SWEEP_THRESHOLD = 5_000;

const SIMPLE_EMAIL = /^[^\s@,;:<>()[\]\\"']+@[^\s@,;:<>()[\]\\"']+\.[^\s@,;:<>()[\]\\"']+$/;

export const isValidRecipient = (email: string): boolean =>
  !/[\r\n]/.test(email) && SIMPLE_EMAIL.test(email);

export const isDemoDomain = (email: string): boolean => {
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return domain === DEMO_DOMAIN || domain.endsWith(`.${DEMO_DOMAIN}`);
};

// Khoá đếm hạn mức của một địa chỉ (đã qua isValidRecipient). KHÔNG dùng làm địa chỉ gửi.
export const recipientKey = (email: string): string => {
  const lower = email.toLowerCase();
  const at = lower.lastIndexOf("@");
  let local = lower.slice(0, at);
  let domain = lower.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (GMAIL_DOMAINS.has(domain)) {
    domain = "gmail.com";
    local = local.replaceAll(".", "");
  }
  return `${local}@${domain}`;
};

// Ai gây ra thư: accountId = userId chủ đơn (khoá của (e)); quota = hạng hạn mức (events.ts)
export type MailSource = { accountId: number; quota: MailQuota };

export type GuardVerdict = { ok: true } | { ok: false; reason: SkipReason };

export type RecipientGuard = {
  // Kiểm và, nếu cho qua, tính luôn 1 lần vào hạn mức (trừ thư do Quản lý gây ra)
  admit(email: string, source: MailSource): GuardVerdict;
  reset(): void;
};

export const createRecipientGuard = (opts: {
  nodeEnv: string;
  limit?: number;
  globalLimit?: number;
  accountLimit?: number;
  windowMs?: number;
  now?: () => number;
  // Cảnh báo khi chạm hạn mức tổng (mặc định logger.warn qua log.ts)
  warnGlobalLimit?: (limit: number) => void;
}): RecipientGuard => {
  const limit = opts.limit ?? RECIPIENT_LIMIT;
  const globalLimit = opts.globalLimit ?? GLOBAL_DAILY_LIMIT;
  const accountLimit = opts.accountLimit ?? ACCOUNT_LIMIT;
  const warnGlobalLimit = opts.warnGlobalLimit ?? logGlobalLimitReached;
  const windowMs = opts.windowMs ?? RECIPIENT_WINDOW_MS;
  const now = opts.now ?? Date.now;
  const sent = new Map<string, number[]>();
  const byAccount = new Map<number, number[]>();
  // Mốc thời gian mọi việc đã qua guard (tối đa globalLimit phần tử)
  let all: number[] = [];
  let lastGlobalWarnAt: number | null = null;

  const recentIn = <K>(map: Map<K, number[]>, key: K, at: number): number[] => {
    const kept = (map.get(key) ?? []).filter((t) => at - t < windowMs);
    if (kept.length === 0) map.delete(key);
    else map.set(key, kept);
    return kept;
  };
  const recent = (key: string, at: number): number[] => recentIn(sent, key, at);

  const sweep = (at: number) => {
    if (sent.size > SWEEP_THRESHOLD) for (const key of [...sent.keys()]) recent(key, at);
    if (byAccount.size > SWEEP_THRESHOLD) {
      for (const id of [...byAccount.keys()]) recentIn(byAccount, id, at);
    }
  };

  // Chạm hạn mức tổng: cảnh báo người vận hành tối đa 1 lần / giờ
  const globalLimitHit = (at: number): GuardVerdict => {
    if (lastGlobalWarnAt === null || at - lastGlobalWarnAt >= GLOBAL_LIMIT_WARN_INTERVAL_MS) {
      lastGlobalWarnAt = at;
      warnGlobalLimit(globalLimit);
    }
    return { ok: false, reason: "global_limit" };
  };

  return {
    admit(email, { accountId, quota }) {
      if (!isValidRecipient(email)) return { ok: false, reason: "invalid_recipient" };
      if (opts.nodeEnv === "production" && isDemoDomain(email)) {
        return { ok: false, reason: "demo_domain" };
      }
      if (quota === "admin") return { ok: true }; // không chặn, không tính hạn mức
      const at = now();
      sweep(at);
      if (quota === "security") {
        // Chỉ hạn mức tổng (d); không (b), (e)
        all = all.filter((t) => at - t < windowMs);
        if (all.length >= globalLimit) return globalLimitHit(at);
        all.push(at);
        return { ok: true };
      }
      const key = recipientKey(email);
      const times = recent(key, at);
      if (times.length >= limit) return { ok: false, reason: "recipient_limit" };
      const accountTimes = recentIn(byAccount, accountId, at);
      if (accountTimes.length >= accountLimit) return { ok: false, reason: "account_limit" };
      all = all.filter((t) => at - t < windowMs);
      if (all.length >= globalLimit) return globalLimitHit(at);
      all.push(at);
      sent.set(key, [...times, at]);
      byAccount.set(accountId, [...accountTimes, at]);
      return { ok: true };
    },
    reset() {
      sent.clear();
      byAccount.clear();
      all = [];
      lastGlobalWarnAt = null;
    },
  };
};
