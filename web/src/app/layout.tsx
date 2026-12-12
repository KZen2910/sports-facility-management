import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Be_Vietnam_Pro } from "next/font/google";
import { Suspense } from "react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { HideInAdmin } from "@/components/layout/hide-in-admin";
import { NavProgress } from "@/components/layout/nav-progress";
import { SkipLink, MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SeasonEffects } from "@/components/theme/season-effects";
import { SeasonPreviewBar } from "@/components/theme/season-preview-bar";
import { RegisterServiceWorker } from "@/components/pwa/register-service-worker";
import { QueryProvider } from "@/components/providers/query-provider";
import { LazyToaster } from "@/components/ui/lazy-toaster";
import { ChatWidget } from "@/features/chat-widget/components/chat-widget";
import { TourRoot } from "@/features/guided-tours/components/tour-root";
import { getSeasonConfig, serializeSeasons } from "@/features/seasonal-themes/server";
import { SEASON_CONFIG_ELEMENT_ID } from "@/lib/season-keys";
import { SEASON_INIT_SCRIPT } from "@/lib/season-init";
import { getSiteUrl, siteConfig } from "@/lib/site";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Không thêm app/loading.tsx (ở gốc): layout các khu vực cần đăng nhập sẽ nằm trong Suspense và
// redirect về /login thành chuyển trang phía trình duyệt (HTTP 200) thay vì 307. Skeleton đặt ở
// thư mục từng trang, ví dụ app/account/loading.tsx.

// Font có đủ dấu tiếng Việt; biến --font-sans được globals.css dùng làm font mặc định.
const fontSans = Be_Vietnam_Pro({
  variable: "--font-sans",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  // BUG-03: 4 độ đậm × 2 subset = 8 file preload ưu tiên cao, tranh băng thông với ảnh LCP trên mạng
  // chậm. Không preload: trình duyệt tải font khi gặp chữ cần dùng (display swap + font dự phòng đã
  // chỉnh cỡ của next/font nên không nhảy bố cục).
  preload: false,
});

// Font tiêu đề (design-direction mục 3): h1, h2 khối, tên cụm sân, số tiền lớn. Chỉ 2 độ đậm. Không
// preload (cùng lý do BUG-03); next/font tự tạo font dự phòng đã chỉnh cỡ nên đổi font không nhảy
// bố cục (CLS đo lại trong docs/lighthouse.md).
const fontHeading = Barlow_Condensed({
  variable: "--font-barlow",
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  // URL tuyệt đối cho canonical, Open Graph (SITE_URL, design venue-browse 4.1)
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: `${siteConfig.name} – Đặt sân bóng đá mini, pickleball, cầu lông online`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: siteConfig.name,
    title: siteConfig.name,
    description: siteConfig.description,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Màu thanh trạng thái / thanh địa chỉ theo giao diện (PWA đã cài, Chrome Android)
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0f6b3a" },
    { media: "(prefers-color-scheme: dark)", color: "#0a130e" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Cấu hình chủ đề theo mùa: fetch có data cache 60 giây, không đọc cookie / header nên trang công khai
  // vẫn ISR (ADR-0025). Không bao giờ ném lỗi (lỗi → mặc định).
  const seasons = await getSeasonConfig();
  return (
    // suppressHydrationWarning: script trong <head> thêm lớp "dark" / color-scheme trước khi React
    // hydrate nên thuộc tính của <html> khác bản server; chỉ bỏ cảnh báo của đúng phần tử này.
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${fontSans.variable} ${fontHeading.variable} h-full antialiased`}
    >
      <head>
        {/* Chống nháy trắng khi chọn giao diện tối: chạy trước khi vẽ (lib/theme.ts) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Chủ đề theo mùa (ADR-0025): JSON cấu hình + script cố định gắn data-season* trước lần vẽ đầu.
            Đặt SAU script giao diện tối để lớp "dark" có trước. */}
        <script
          type="application/json"
          id={SEASON_CONFIG_ELEMENT_ID}
          dangerouslySetInnerHTML={{ __html: serializeSeasons(seasons) }}
        />
        <script dangerouslySetInnerHTML={{ __html: SEASON_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <SkipLink />
        {/* Thanh tải chuyển trang (ui-shell): useSearchParams cần Suspense riêng ở trang tĩnh / ISR; chỉ cây con này render phía trình duyệt */}
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        <QueryProvider>
          <SiteHeader />
          <main
            id={MAIN_CONTENT_ID}
            tabIndex={-1}
            className="flex flex-1 flex-col focus:outline-none"
          >
            {children}
          </main>
          <HideInAdmin>
            <SiteFooter />
          </HideInAdmin>
          <BottomNav />
          {/* Nút nổi Rái Cá (tầng 0, vài KB); khung chat và linh vật 3D chỉ tải khi người dùng mở */}
          <ChatWidget />
          {/* Bài hướng dẫn từng bước (tầng 0 ≤ 1,5 KB; bộ chạy và gợi ý nạp lười khi cần, ADR-0018) */}
          <TourRoot />
          {/* top-center ở mọi cỡ màn hình: không bị thanh đáy (BottomNav) hay thanh xác nhận che */}
          <LazyToaster richColors position="top-center" />
          <RegisterServiceWorker />
          {/* Chủ đề theo mùa: thanh xem trước (Quản lý) và cổng nạp tuyết toàn trang; cả hai trả null ở server */}
          <SeasonPreviewBar />
          <SeasonEffects />
        </QueryProvider>
      </body>
    </html>
  );
}
