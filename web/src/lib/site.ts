// Thông tin chung của trang web, dùng cho metadata, header, footer.
export const siteConfig = {
  name: "Đặt Sân Thể Thao",
  description:
    "Tìm và đặt sân bóng đá mini, pickleball, cầu lông online: xem giờ trống, giá theo khung giờ, đặt một lần hoặc định kỳ hằng tuần.",
} as const;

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
