// Thông tin chung của trang web, dùng cho metadata, header, footer.
export const siteConfig = {
  name: "sports-facility-management",
  description:
    "Tìm và đặt sân thể thao online: bóng đá mini, pickleball, cầu lông. Xem giờ trống, giá theo khung giờ, đặt một lần hoặc định kỳ hằng tuần.",
} as const;

/** Tiêu đề trang chủ và mặc định: cụm tiếng Việt lên trước, gọn (khoảng 50 ký tự) để Google không cắt. */
export const DEFAULT_TITLE = `Đặt sân thể thao online | ${siteConfig.name}`;

export const DEFAULT_SITE_URL = "http://localhost:3000";

/**
 * Địa chỉ gốc của web (bỏ "/" cuối) từ biến SITE_URL, dùng cho canonical, Open Graph, sitemap,
 * JSON-LD (design venue-browse 4.1). Không có / sai định dạng → http://localhost:3000.
 * Hàm thuần nhận giá trị biến để test được; chỉ gọi ở server (trình duyệt không có SITE_URL).
 */
export function resolveSiteUrl(value: string | undefined): string {
  const raw = value?.trim().replace(/\/+$/, "");
  if (!raw) return DEFAULT_SITE_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return DEFAULT_SITE_URL;
    return raw;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

/** SITE_URL của môi trường đang chạy (server). */
export const getSiteUrl = (): string => resolveSiteUrl(process.env.SITE_URL);

/** Ghép đường dẫn tuyệt đối: ("http://a.vn", "/venues") → "http://a.vn/venues". */
export const absoluteUrl = (path: string, siteUrl: string = getSiteUrl()): string =>
  `${siteUrl}${path.startsWith("/") ? path : `/${path}`}`;

/**
 * Ảnh Open Graph chung (app/opengraph-image.tsx). Trang tự đặt `openGraph` trong metadata sẽ thay cả
 * khối openGraph của layout (Next gộp nông) nên phải khai báo lại `images: [OG_IMAGE]`.
 */
export const OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: `${siteConfig.name} – Đặt sân bóng đá mini, pickleball, cầu lông online`,
} as const;
