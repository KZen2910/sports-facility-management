import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

// Trang riêng tư không cho lập chỉ mục (layout của từng khu vực cũng đặt robots: noindex).
// Dòng sitemap trỏ tới app/sitemap.ts theo SITE_URL (design venue-browse 4.5).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/staff", "/account", "/booking", "/offline"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
