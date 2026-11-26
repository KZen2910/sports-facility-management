import type { BrowserOptions, Breadcrumb, ErrorEvent, Event } from "@sentry/nextjs";

type TransactionEvent = Parameters<NonNullable<BrowserOptions["beforeSendTransaction"]>>[0];

// Cấu hình Sentry dùng chung cho trình duyệt, server Node và edge (bước 14, docs/plan.md 6.5).
// Chỉ import KIỂU từ @sentry/nextjs: file này không kéo SDK vào bundle. SDK chỉ được tải (import động)
// khi có NEXT_PUBLIC_SENTRY_DSN, nên build / máy dev / CI không có DSN thì không khởi tạo gì và không
// thêm JS cho trang.
//
// Quyền riêng tư (Chính sách bảo mật mục 5): dataCollection tắt hết (tương đương sendDefaultPii = false), không Session Replay, không đo
// hiệu năng (tracing); beforeSend xoá cookie, header nhạy cảm, IP và query / hash của mọi URL (URL
// khu Quản lý có `q` = họ tên, email, SĐT khách – T-1 admin-bookings; /login có `next`).

/** DSN đã cắt khoảng trắng; trống / không phải URL https? → null (không bật Sentry). */
export function readSentryDsn(value: string | undefined): string | null {
  const dsn = value?.trim();
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    return url.protocol === "https:" || url.protocol === "http:" ? dsn : null;
  } catch {
    return null;
  }
}

/** "https://a.vn/admin/bookings?q=An#x" → "https://a.vn/admin/bookings"; đường dẫn tương đối giữ nguyên dạng. */
export function stripUrlQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

const SENSITIVE_HEADERS = new Set([
  "cookie",
  "set-cookie",
  "authorization",
  "x-internal-key",
  "x-client-ip",
  "x-forwarded-for",
  "x-real-ip",
  "referer",
]);

/** Xoá dữ liệu nhạy cảm khỏi event trước khi gửi (beforeSend / beforeSendTransaction). */
export function scrubEvent<T extends Event>(event: T): T {
  const { request } = event;
  if (request) {
    delete request.cookies;
    delete request.query_string;
    delete request.data;
    if (request.url) request.url = stripUrlQuery(request.url);
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (SENSITIVE_HEADERS.has(name.toLowerCase())) delete request.headers[name];
      }
    }
  }
  if (event.user) {
    // Chỉ giữ id (nếu có) để biết lỗi lặp lại ở một người; bỏ IP, email, tên.
    event.user = event.user.id !== undefined ? { id: event.user.id } : {};
  }
  if (event.transaction) event.transaction = stripUrlQuery(event.transaction);
  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  return event;
}

/** Breadcrumb điều hướng (from / to) và fetch / xhr (url): bỏ query, hash. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const data = breadcrumb.data;
  if (!data) return breadcrumb;
  const next: Record<string, unknown> = { ...data };
  for (const key of ["url", "from", "to"]) {
    if (typeof next[key] === "string") next[key] = stripUrlQuery(next[key] as string);
  }
  return { ...breadcrumb, data: next };
}

/** Tuỳ chọn init chung. `environment` lấy từ NODE_ENV (production / development). */
export function sentryOptions(dsn: string, environment: string | undefined) {
  return {
    dsn,
    environment: environment ?? "production",
    // SDK v11 thay cờ `sendDefaultPii: false` bằng `dataCollection` (đặt từng loại): không tự gắn
    // thông tin người dùng / IP, không cookie, header, body, query của URL.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
    },
    // Không đo hiệu năng (tracing): không gửi transaction mang URL; bớt việc cho trình duyệt.
    tracesSampleRate: 0,
    // Không Session Replay (không quay màn hình người dùng); bỏ phòng khi SDK tự thêm.
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    integrations: <I extends { name: string }>(defaults: I[]) =>
      defaults.filter((i) => i.name !== "Replay" && i.name !== "ReplayCanvas"),
    beforeSend: (event: ErrorEvent) => scrubEvent(event),
    beforeSendTransaction: (event: TransactionEvent) => scrubEvent(event),
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => scrubBreadcrumb(breadcrumb),
  } satisfies BrowserOptions;
}

type SentrySdk = { init: (options: ReturnType<typeof sentryOptions>) => unknown };

/**
 * Khởi tạo Sentry nếu có DSN. `load` là import động của SDK (truyền vào để test được): không DSN thì
 * KHÔNG gọi `load`, nên SDK không được tải. Trả về true khi đã init.
 */
export async function initSentry(
  dsnValue: string | undefined,
  environment: string | undefined,
  load: () => Promise<SentrySdk>,
): Promise<boolean> {
  const dsn = readSentryDsn(dsnValue);
  if (!dsn) return false;
  const sdk = await load();
  sdk.init(sentryOptions(dsn, environment));
  return true;
}
