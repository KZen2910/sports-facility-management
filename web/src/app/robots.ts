import type { MetadataRoute } from "next";

// Trang riêng tư không cho lập chỉ mục (layout của từng khu vực cũng đặt robots: noindex).
// Dòng sitemap thêm khi có app/sitemap.ts (bước 4) và biết tên miền deploy.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/staff", "/account", "/booking"],
    },
  };
}
