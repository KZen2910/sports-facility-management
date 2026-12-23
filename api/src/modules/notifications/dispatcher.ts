import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { env } from "../../config/env";
import { fromAddressOf } from "../../config/envSchema";
import { buildQrPart } from "./checkInQr";
import { clearDelayed } from "./delayed";
import { isOptedOut } from "./emailGroups";
import { loadEvent } from "./event.load";
import { type EmailKind, type NotificationEvent, quotaOf, refOf } from "./events";
import { IN_APP_OF, createInApp, logInAppFailure, logInAppSkipped } from "./inApp";
import type { EventContext } from "./inApp.types";
import type { EmailData } from "./templates/types";
import { errorCodeOf, logAttemptFailed, logEmail } from "./log";
import { type MailTransport, MemoryTransport, type OutgoingMail, createMailer } from "./mailer";
import { type RecipientGuard, createRecipientGuard } from "./recipientGuard";
import { sendWithRetry } from "./retry";
import { renderEmail } from "./templates/render";
import { armedCount, nextChange, resetWaitsForTest, signalChange, wakeAll } from "./wait";

// Hàng đợi gửi email trong bộ nhớ của tiến trình API (design email 2, 3; ADR-0014).
// Mỗi việc: (setImmediate) nạp dữ liệu (MỘT bước quyết định chung, ADR-0042) → tạo thông báo trong web
// → dựng thư → kiểm người nhận → gửi có thử lại → log.
// Lý do bỏ ở mức SỰ KIỆN (undone, superseded, unchanged, not_found) chặn cả hai kênh; lý do bỏ ở mức
// NGƯỜI NHẬN EMAIL (opted_out, hạn mức) chỉ chặn email. Email tắt (không có transport) thì kênh trong
// web vẫn chạy.
// - Chạy SAU khi controller đã trả response (setImmediate), không giữ khoá DB nào.
// - Tối đa MAX_PENDING việc CHƯA có kết quả cuối, tính cả việc đang chờ thử lại [Q-QA-08]; đầy →
//   việc mới bị bỏ, log `skipped reason=queue_full` (SMTP chết lâu không làm bộ nhớ phình mãi).
// - Mọi lỗi của việc nền được `.catch` ghi log: một unhandled rejection làm Node dừng tiến trình
//   (API sập) – rủi ro số 1 của design mục 6.

export const MAX_PENDING = 500;

// Tạo transport MỘT lần khi khởi động (null = email tắt, đã log 1 dòng trong createMailer)
let transport: MailTransport | null = createMailer(env);
const defaultGuard = (): RecipientGuard =>
  createRecipientGuard({ nodeEnv: env.NODE_ENV, globalLimit: env.EMAIL_DAILY_LIMIT });
let guard = defaultGuard();

// Số việc chưa có kết quả cuối. `generation` tăng khi reset (test) để việc cũ không đụng bộ đếm mới.
let active = 0;
let generation = 0;

const messageDomain = fromAddressOf(env.SMTP_FROM)?.split("@").pop() ?? "localhost";

// Message-ID cố định cho mọi lần thử của một việc (design 2.2)
const messageIdOf = (event: NotificationEvent): string =>
  `<email-${event.kind.toLowerCase().replace(/_/g, "-")}-${refOf(event).split(":")[1] ?? "0"}-${randomUUID()}@${messageDomain}>`;

// kind / ref đọc MỘT lần, đồng bộ trong enqueue (sự kiện hỏng → ném ngay, notify bắt)
type JobContext = { kind: EmailKind; ref: string; to?: string; attempts: number };

// Lỗi chỉ ghi log (mã lỗi, không message), không ảnh hưởng email và không ném ra ngoài
const runInAppChannel = async (
  event: NotificationEvent,
  data: EmailData,
  context: EventContext,
  { kind, ref }: JobContext,
): Promise<void> => {
  try {
    await createInApp(event, data, context);
  } catch (err) {
    try {
      logInAppFailure(kind, ref, errorCodeOf(err));
    } catch {
      // bỏ qua: không còn chỗ nào an toàn để báo
    }
  }
};

const dispatch = async (
  event: NotificationEvent,
  mailer: MailTransport | null,
  ctx: JobContext,
  gen: number,
): Promise<void> => {
  const { kind, ref } = ctx;
  const loaded = await loadEvent(event);
  if (gen !== generation) return; // đã reset (chỉ test)
  // Email tắt: lý do bỏ không log từng việc (chỉ 1 dòng lúc khởi động)
  if (!loaded) {
    if (mailer) logEmail({ kind, ref, result: "skipped", reason: "not_found" });
    return;
  }
  if ("skip" in loaded) {
    if (mailer) logEmail({ kind, ref, result: "skipped", reason: loaded.skip });
    return;
  }
  const data = loaded.email;

  // Kênh trong web (ADR-0042): chạy TRƯỚC nhánh email để hàng đợi / thử lại email không làm mất thông báo.
  if (loaded.context) {
    await runInAppChannel(event, data, loaded.context, ctx);
    if (gen !== generation) return;
  }
  if (!mailer) return;
  const to = data.recipient.email;
  ctx.to = to;
  // Tuỳ chọn của khách (BR-14): kiểm NGAY SAU khi nạp dữ liệu, TRƯỚC recipientGuard (thư bị bỏ không
  // tính hạn mức) và trước khi dựng QR / gọi SMTP
  if (isOptedOut(kind, data.recipient.prefs)) {
    logEmail({ kind, ref, to, result: "skipped", reason: "opted_out" });
    return;
  }
  const verdict = guard.admit(to, {
    accountId: data.recipient.userId,
    quota: quotaOf(kind),
  });
  if (!verdict.ok) {
    logEmail({ kind, ref, to, result: "skipped", reason: verdict.reason });
    return;
  }

  // Ảnh QR check-in cho email xác nhận (ADR-0015); lỗi tạo ảnh → không QR, thư vẫn gửi. Dựng SAU
  // kiểm người nhận để thư bị chặn không tốn công tạo ảnh.
  const qr = await buildQrPart(data);
  if (gen !== generation) return;
  const rendered = renderEmail(data, { webUrl: env.WEB_URL, qr: qr.entries });

  // `to` CHỈ là địa chỉ (không tên hiển thị); không cc / bcc / replyTo (BR-05, BR-09)
  const mail: OutgoingMail = {
    from: env.SMTP_FROM,
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    messageId: messageIdOf(event),
    ...(qr.attachments.length > 0 ? { attachments: qr.attachments } : {}),
  };
  const result = await sendWithRetry(mailer, mail, {
    onAttemptFailed: ({ attempt, errorCode, retryInMs }) => {
      ctx.attempts = attempt;
      logAttemptFailed({ kind, ref, to, attempt, errorCode, retryInMs });
    },
  });
  if (result.ok) logEmail({ kind, ref, to, result: "sent", attempts: result.attempts });
  else {
    logEmail({
      kind,
      ref,
      to,
      result: "failed",
      attempts: result.attempts,
      errorCode: result.errorCode,
      ...(result.outcomeUnknown ? { reason: "timeout_unknown" as const } : {}),
    });
  }
};

const nextImmediate = () => new Promise<void>((resolve) => setImmediate(resolve));

// Đưa một việc vào hàng đợi. Đồng bộ, không ném lỗi ra ngoài (notify bọc thêm try/catch).
export const enqueue = (event: NotificationEvent): void => {
  const mailer = transport;
  // Email tắt và sự kiện không có kênh trong web (thư bảo mật): không có gì để làm
  if (!mailer && IN_APP_OF[event.kind] === null) return;
  const ctx: JobContext = { kind: event.kind, ref: refOf(event), attempts: 0 };
  if (active >= MAX_PENDING) {
    if (mailer) logEmail({ kind: ctx.kind, ref: ctx.ref, result: "skipped", reason: "queue_full" });
    else logInAppSkipped(ctx.kind, ctx.ref, "queue_full");
    return;
  }
  active++;
  const gen = generation;
  void nextImmediate()
    .then(() => dispatch(event, mailer, ctx, gen))
    .catch((err: unknown) => {
      // Lỗi ngoài dự kiến (đọc DB, dựng thư…): chỉ log mã lỗi, không message. Chính bước ghi log
      // cũng có thể ném (console bị thay, stdout hỏng…) → bọc try/catch (L-3).
      try {
        // Email tắt: chỉ còn kênh trong web, ghi nhãn [inapp] để không lẫn vào log email
        if (!mailer) logInAppFailure(ctx.kind, ctx.ref, errorCodeOf(err));
        else {
          logEmail({
            kind: ctx.kind,
            ref: ctx.ref,
            to: ctx.to,
            result: "failed",
            attempts: ctx.attempts,
            errorCode: errorCodeOf(err),
          });
        }
      } catch {
        // bỏ qua: không còn chỗ nào an toàn để báo
      }
    })
    .finally(() => {
      if (gen === generation) active--;
      signalChange();
    })
    // Lưới cuối: không gì trong chuỗi này được thành unhandled rejection (API sập – design 6)
    .catch(() => undefined);
};

// Việc nền khác (thông báo việc, ADR-0042) dùng chung hàng đợi và bộ đếm với email: cùng trần
// MAX_PENDING, cùng drain() / reset trong test. Đồng bộ, không ném lỗi; đầy → bỏ việc, trả false.
export const runInBackground = (job: () => Promise<void>): boolean => {
  if (active >= MAX_PENDING) return false;
  active++;
  const gen = generation;
  void nextImmediate()
    .then(job)
    .catch(() => undefined)
    .finally(() => {
      if (gen === generation) active--;
      signalChange();
    })
    .catch(() => undefined);
  return true;
};

// ----- Chỉ dùng cho test -----

// Các hàm dưới chỉ chạy khi NODE_ENV=test (Nên sửa 1 – review): gọi nhầm trong code chạy thật thì
// ném lỗi ngay thay vì âm thầm đổi transport / guard / bộ đếm của tiến trình đang phục vụ.
const assertTestEnv = (name: string): void => {
  if (env.NODE_ENV !== "test") throw new Error(`${name} chỉ dùng khi NODE_ENV=test`);
};

export const pendingCount = (): number => active;

// Khoảng "yên lặng" (thời gian thật, không có việc nào đổi trạng thái) trước khi drain cho mọi timer
// đang chờ hết giờ ngay. Đủ dài để transport giả làm I/O thật (đọc DB trong hook test) không bị coi
// là treo.
const DRAIN_QUIET_MS = 300;

// Chờ mọi việc đang chạy xong, KỂ CẢ lần thử lại: khi không việc nào tiến triển trong
// DRAIN_QUIET_MS mà vẫn còn timer chờ (thử lại 30 giây / 2 phút, timeout 10 giây của transport
// treo) thì cho các timer đó hết giờ ngay – test không chờ thật, dùng được cả khi đang dùng fake
// timers (đo bằng performance.now, chờ bằng setImmediate). Không gắn handler vào promise của việc
// (lỗi chưa bắt phải lộ ra thành unhandled rejection trong test).
export const drain = async (): Promise<void> => {
  assertTestEnv("drain");
  let change = nextChange().then(() => true);
  let quietSince = performance.now();
  while (active > 0) {
    const changed = await Promise.race([change, nextImmediate().then(() => false)]);
    if (changed) {
      change = nextChange().then(() => true);
      quietSince = performance.now();
    } else if (armedCount() > 0 && performance.now() - quietSince >= DRAIN_QUIET_MS) {
      wakeAll();
    }
  }
};

export const getMemoryTransport = (): MemoryTransport => {
  assertTestEnv("getMemoryTransport");
  if (!(transport instanceof MemoryTransport)) {
    throw new Error("getMemoryTransport chỉ dùng khi NODE_ENV=test");
  }
  return transport;
};

// Email có đang được gửi không (account-tabs AC-06.6): transport khác null (NODE_ENV=test luôn có)
export const isEmailDeliveryEnabled = (): boolean => transport !== null;

// Thay guard (vd. giả lập NODE_ENV=production cho kiểm demo.local); reset trả về guard mặc định
export const setRecipientGuardForTest = (next: RecipientGuard): void => {
  assertTestEnv("setRecipientGuardForTest");
  guard = next;
};

// Thay transport (vd. null = email tắt); reset trả về MemoryTransport
export const setTransportForTest = (next: MailTransport | null): void => {
  assertTestEnv("setTransportForTest");
  transport = next;
};

const memory = transport;

export const resetNotificationsForTest = (): void => {
  assertTestEnv("resetNotificationsForTest");
  generation++;
  active = 0;
  clearDelayed();
  resetWaitsForTest();
  transport = memory;
  if (memory instanceof MemoryTransport) memory.reset();
  guard = defaultGuard();
};
