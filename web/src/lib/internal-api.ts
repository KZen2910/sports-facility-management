// Header nội bộ giữa server Next và API (CAO-1, design.md mục 2.11).
// Server Next gọi API thay trình duyệt (rewrites /api/*, getCurrentUser khi render) nên API thấy
// IP của server Next. Next gửi kèm khoá bí mật và IP người dùng; API chỉ tin x-client-ip khi khoá đúng
// (api/src/middlewares/rateLimit.ts `clientKey`). Không import next/headers: proxy.ts cũng dùng file này.
// Không log giá trị các header này.

import "server-only";

export const INTERNAL_KEY_HEADER = "x-internal-key";
export const CLIENT_IP_HEADER = "x-client-ip";

type HeaderSource = Pick<Headers, "get">;

/**
 * IP người dùng từ request tới server Next: phần tử đầu của `x-forwarded-for`, không có thì `x-real-ip`.
 * Chỉ tin được khi phía trước Next có proxy ghi đè các header này (Vercel làm sẵn; tự host thì cần
 * Nginx / Caddy ghi đè, không nối thêm giá trị client gửi – design.md mục 2.12).
 */
export function clientIpFrom(headers: HeaderSource): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const realIp = headers.get("x-real-ip")?.trim();
  return realIp ? realIp : null;
}

/**
 * Header nội bộ gửi kèm request tới API. Không có INTERNAL_API_KEY (máy dev, CI) → không gửi gì,
 * API đếm rate limit theo IP server Next. Đọc biến môi trường lúc gọi (không lúc build).
 */
export function internalApiHeaders(
  incoming: HeaderSource,
  internalApiKey: string | undefined = process.env.INTERNAL_API_KEY,
): Record<string, string> {
  if (!internalApiKey) return {};
  const result: Record<string, string> = { [INTERNAL_KEY_HEADER]: internalApiKey };
  const ip = clientIpFrom(incoming);
  if (ip) result[CLIENT_IP_HEADER] = ip;
  return result;
}

/**
 * Header nội bộ cho request TỪ TRÌNH DUYỆT đi qua proxy /api/* (proxy.ts). Không xác định được IP
 * người dùng → không gửi gì, kể cả khoá (TH-1): request có khoá mà không kèm IP được API đếm vào
 * hạn mức "internal-render" dành cho render server (ADR-0006), trình duyệt không được dùng hạn mức đó.
 * Render server (server.ts, lib/auth.ts) vẫn dùng internalApiHeaders: gửi khoá dù không có IP.
 */
export function browserProxyHeaders(
  incoming: HeaderSource,
  internalApiKey: string | undefined = process.env.INTERNAL_API_KEY,
): Record<string, string> {
  if (clientIpFrom(incoming) === null) return {};
  return internalApiHeaders(incoming, internalApiKey);
}
