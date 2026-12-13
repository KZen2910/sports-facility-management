import * as Sentry from "@sentry/node";
import type { ErrorEvent, NodeOptions } from "@sentry/node";
import { setErrorReporter } from "./errorReporter";
import { redactSessionIds } from "./redact";

// Sentry cho API (plan 6.5, bước 14). Chỉ bật khi có SENTRY_DSN; không có thì không làm gì (máy dev,
// CI, test không cần secret). Chỉ gửi lỗi 5xx do errorHandler báo (reportError, lib/errorReporter.ts) và lỗi không bắt
// (uncaughtException / unhandledRejection – tích hợp mặc định của Sentry). Lỗi 4xx (AppError, body
// hỏng) là lỗi của client, không gửi. Không gửi dữ liệu cá nhân: @sentry/node 11 thay tuỳ chọn
// `sendDefaultPii` bằng `dataCollection` (SENTRY_DATA_COLLECTION – tắt user, cookie, body, query, biến
// cục bộ, dữ liệu truy vấn DB); beforeSend vẫn xoá cookie, header xác thực, body, query, IP (lưới an toàn).

export type SentryConfig = {
  dsn: string | undefined;
  environment: string;
  release: string | undefined;
};

// Header bị xoá khỏi event (so khớp không phân biệt hoa thường)
const SENSITIVE_HEADERS = new Set(["cookie", "authorization", "x-internal-key", "set-cookie"]);

// Tích hợp mặc định bị bỏ:
// - Express: tự bắt lỗi ở tầng router, kể cả lỗi 4xx (AppError) → dùng reportError trong errorHandler.
// - Pino: gửi log level error thành event / log của Sentry (log có thể chứa dữ liệu nghiệp vụ).
// - Console: lưu console.* làm breadcrumb.
// - LocalVariables(Async): gửi giá trị biến cục bộ trong stack (có thể là mật khẩu, email).
export const DISABLED_INTEGRATIONS: ReadonlySet<string> = new Set([
  "Express",
  "Pino",
  "Console",
  "LocalVariables",
  "LocalVariablesAsync",
]);

// Tương đương `sendDefaultPii: false` của bản cũ, chặt hơn: chỉ giữ header request không nhạy cảm
// (user-agent, content-type...) để biết bối cảnh lỗi.
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { deny: [...SENSITIVE_HEADERS] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  stackFrameVariables: false,
  databaseQueryData: false,
  queues: false,
} satisfies NonNullable<NodeOptions["dataCollection"]>;

// Bỏ query string và fragment khỏi URL: query có thể chứa email / SĐT khách (vd ?q= ở /api/admin/bookings).
// Cũng che `public_id` phiên trong đường dẫn (/api/me/sessions/:id), cùng quy tắc với log (T-1).
export const stripUrlQuery = (url: string): string => redactSessionIds(url.split(/[?#]/)[0] ?? "");

// Xoá dữ liệu nhạy cảm trước khi gửi. Trả về chính event (đã sửa).
export const scrubEvent = (event: ErrorEvent): ErrorEvent => {
  const request = event.request;
  if (request) {
    delete request.cookies;
    delete request.data; // body request (có thể có mật khẩu)
    delete request.query_string;
    if (typeof request.url === "string") request.url = stripUrlQuery(request.url);
    if (request.headers) {
      for (const key of Object.keys(request.headers)) {
        if (SENSITIVE_HEADERS.has(key.toLowerCase())) delete request.headers[key];
      }
    }
  }
  if (event.user) {
    delete event.user.ip_address;
    delete event.user.email;
  }
  if (typeof event.transaction === "string") event.transaction = stripUrlQuery(event.transaction);
  if (event.breadcrumbs) {
    for (const crumb of event.breadcrumbs) {
      const url = crumb.data?.["url"];
      if (typeof url === "string" && crumb.data) crumb.data["url"] = stripUrlQuery(url);
    }
  }
  return event;
};

export const buildSentryOptions = (config: SentryConfig & { dsn: string }): NodeOptions => ({
  dsn: config.dsn,
  environment: config.environment,
  release: config.release,
  dataCollection: SENTRY_DATA_COLLECTION,
  includeLocalVariables: false,
  // Chỉ báo lỗi, không đo hiệu năng (tracing): không bật tracesSampleRate
  integrations: (defaults) => defaults.filter((i) => !DISABLED_INTEGRATIONS.has(i.name)),
  beforeSend: (event) => scrubEvent(event),
  beforeBreadcrumb: (breadcrumb) => {
    // Breadcrumb http có URL kèm query string; bỏ phần query và fragment
    const url = breadcrumb.data?.["url"];
    if (typeof url === "string" && breadcrumb.data) {
      breadcrumb.data["url"] = stripUrlQuery(url);
    }
    return breadcrumb;
  },
});

// Gọi MỘT lần, trước khi nạp express (src/instrument.ts). Trả true nếu đã khởi tạo; khi đó lỗi 500 từ
// errorHandler (reportError trong lib/errorReporter.ts) được gửi bằng Sentry.captureException.
export const initSentry = (
  config: SentryConfig,
  init: (options: NodeOptions) => unknown = Sentry.init,
  capture: (err: unknown) => unknown = Sentry.captureException,
): boolean => {
  if (!config.dsn) return false;
  init(buildSentryOptions({ ...config, dsn: config.dsn }));
  setErrorReporter((err) => {
    capture(err);
  });
  return true;
};
