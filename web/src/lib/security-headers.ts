// Header bảo mật theo đường dẫn cho `headers()` của next.config.ts. Hàm thuần để test được;
// next.config.ts import bằng đường dẫn tương đối (không dùng alias "@/", không import gói chỉ chạy
// trong Next) – như env-config.ts.

import { buildCsp } from "./csp";

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

/**
 * T-1 (review bảo mật admin-bookings): URL của khu Quản lý mang bộ lọc nhạy cảm (`q` = họ tên, email,
 * SĐT khách; `bookingId`). `Referrer-Policy: same-origin` để link ra ngoài (Google Maps, mailto…) không
 * gửi kèm địa chỉ trang, kể cả phần origin. `/admin/:path*` khớp cả `/admin` (không đoạn nào) –
 * `caseSensitiveRoutes` bật nên `/ADMIN` không khớp, nhưng route đó vốn trả 404.
 */
export function securityHeaders(
  nodeEnv: string | undefined = process.env.NODE_ENV,
  env: Record<string, string | undefined> = process.env,
): HeaderRule[] {
  // Dev: href luôn là /themes/<id>.css?v=dev nên cache immutable sẽ giữ CSS cũ 1 năm → dev luôn hỏi lại.
  const themeCache =
    nodeEnv === "production"
      ? "public, max-age=31536000, immutable"
      : "no-cache, no-store, must-revalidate";
  return [
    // CSP (ADR-0040): bật thật (không Report-Only); mọi đường dẫn.
    {
      source: "/:path*",
      headers: [{ key: "Content-Security-Policy", value: buildCsp({ ...env, NODE_ENV: nodeEnv }) }],
    },
    {
      source: "/admin/:path*",
      headers: [{ key: "Referrer-Policy", value: "same-origin" }],
    },
    // Chủ đề theo mùa (ADR-0025): noel.css (URL có ?v=<BUILD_ID>) và ảnh noel/*.vN.svg (tên có hậu tố
    // phiên bản) không bao giờ đổi nội dung ở cùng URL → cache 1 năm (chỉ production; dev trả no-cache). Sửa nội dung một SVG thì PHẢI
    // tăng hậu tố vN (đổi tên file) và sửa url() trong noel.css, nếu không người dùng giữ ảnh cũ 1 năm.
    {
      source: "/themes/:path*",
      headers: [{ key: "Cache-Control", value: themeCache }],
    },
    // PWA (ui-polish đợt 6): trình duyệt luôn hỏi lại sw.js để nhận bản mới (không để CDN / cache HTTP
    // giữ service worker cũ nhiều ngày).
    {
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
    },
  ];
}
