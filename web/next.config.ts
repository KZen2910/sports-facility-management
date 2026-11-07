import path from "node:path";
import type { NextConfig } from "next";

// Địa chỉ API chỉ dùng ở server (rewrites, server component); trình duyệt không thấy biến này.
const apiUrl = (process.env.API_URL ?? "http://localhost:5000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Tắt Cache Components: thiết kế đã duyệt dùng route segment config (`revalidate` cho ISR
  // ở /venues/[slug], `dynamic = "force-dynamic"` cho trang cần đăng nhập), hai cấu hình
  // này báo lỗi khi bật Cache Components.
  cacheComponents: false,
  turbopack: {
    // Repo có package-lock.json ở thư mục gốc (Prettier, Husky): chỉ định gốc là web/
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // ADR-0002: trình duyệt gọi /api/... cùng domain với web, Next chuyển tiếp sang API.
  // Cookie phiên là cookie bên thứ nhất nên SameSite=Lax chạy được trên mọi trình duyệt.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
