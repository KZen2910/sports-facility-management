import type { MetadataRoute } from "next";
import { PWA_COLORS } from "@/lib/pwa";
import { siteConfig } from "@/lib/site";

// Web app manifest (ui-polish đợt 6, mục 3). Icon PNG tĩnh trong public/icons/ vẽ từ logo; icon
// "maskable" để chừa vùng an toàn cho các hình cắt tròn / bo góc của Android.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: "sports-facility",
    description: siteConfig.description,
    lang: "vi",
    dir: "ltr",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: PWA_COLORS.background,
    theme_color: PWA_COLORS.theme,
    categories: ["sports", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Tìm sân", url: "/venues" },
      { name: "Đơn của tôi", url: "/account/bookings" },
    ],
  };
}
