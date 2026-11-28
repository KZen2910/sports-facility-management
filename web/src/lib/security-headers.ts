// Header bảo mật theo đường dẫn cho `headers()` của next.config.ts. Hàm thuần để test được;
// next.config.ts import bằng đường dẫn tương đối (không dùng alias "@/", không import gói chỉ chạy
// trong Next) – như env-config.ts.

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

/**
 * T-1 (review bảo mật admin-bookings): URL của khu Quản lý mang bộ lọc nhạy cảm (`q` = họ tên, email,
 * SĐT khách; `bookingId`). `Referrer-Policy: same-origin` để link ra ngoài (Google Maps, mailto…) không
 * gửi kèm địa chỉ trang, kể cả phần origin. `/admin/:path*` khớp cả `/admin` (không đoạn nào) –
 * `caseSensitiveRoutes` bật nên `/ADMIN` không khớp, nhưng route đó vốn trả 404.
 */
export function securityHeaders(): HeaderRule[] {
  return [
    {
      source: "/admin/:path*",
      headers: [{ key: "Referrer-Policy", value: "same-origin" }],
    },
    // PWA (ui-polish đợt 6): trình duyệt luôn hỏi lại sw.js để nhận bản mới (không để CDN / cache HTTP
    // giữ service worker cũ nhiều ngày).
    {
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
    },
  ];
}
