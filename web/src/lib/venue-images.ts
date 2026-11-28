// Thư viện ảnh cụm sân (ui-polish design-api.md): MỘT nguồn ở web cho 15 key và câu mô tả (alt).
// Danh sách key khớp VENUE_IMAGE_KEYS của API (api/src/lib/venueImages.ts, venue-images.parity.test.ts
// so hai bên); câu mô tả lấy từ public/venues/CREDITS.md. File ảnh: public/venues/<key>.webp,
// 1600×1000 (16:10). KHÔNG import Zod: file này dùng ở proxy.ts và thẻ cụm sân của trang công khai.

export type VenueImageSport = "football" | "pickleball" | "badminton";

/**
 * Ảnh của một cụm sân trong response API (GET /api/venues, /api/venues/:slug, /api/admin/venues…).
 * API bỏ key lạ: `coverImage` null = chưa có ảnh bìa (web vẽ minh hoạ theo môn); `gallery` luôn là
 * mảng (≤ 4, không trùng, không chứa ảnh bìa).
 */
export type VenueImages = { coverImage: string | null; gallery: string[] };

export type VenueImage = {
  key: string;
  sport: VenueImageSport;
  /** Mô tả ảnh tiếng Việt, dùng làm `alt`. */
  alt: string;
};

export const VENUE_IMAGES: readonly VenueImage[] = [
  {
    key: "football-1",
    sport: "football",
    alt: "Sân bóng đá mini cỏ nhân tạo có lưới bao quanh, nhìn từ trên cao",
  },
  {
    key: "football-2",
    sport: "football",
    alt: "Góc sân bóng đá mini cỏ nhân tạo với khung thành nhỏ",
  },
  {
    key: "football-3",
    sport: "football",
    alt: "Sân cỏ nhân tạo vạch trắng và khung thành dưới đèn đêm",
  },
  { key: "football-4", sport: "football", alt: "Sân bóng cỏ nhân tạo sáng đèn pha buổi tối" },
  {
    key: "football-5",
    sport: "football",
    alt: "Quả bóng đá trên mặt cỏ nhân tạo dưới dây đèn vàng",
  },
  {
    key: "pickleball-1",
    sport: "pickleball",
    alt: "Cụm sân pickleball ngoài trời có hàng rào, xung quanh nhiều cây xanh",
  },
  {
    key: "pickleball-2",
    sport: "pickleball",
    alt: "Sân pickleball ngoài trời lên đèn lúc chạng vạng",
  },
  {
    key: "pickleball-3",
    sport: "pickleball",
    alt: "Hai vợt pickleball màu xanh và bóng vàng đặt cạnh lưới",
  },
  { key: "pickleball-4", sport: "pickleball", alt: "Bóng pickleball vàng trên vạch sân" },
  {
    key: "pickleball-5",
    sport: "pickleball",
    alt: "Tay cầm vợt pickleball chuẩn bị giao bóng sát lưới",
  },
  {
    key: "badminton-1",
    sport: "badminton",
    alt: "Nhà thi đấu cầu lông trong nhà, sàn xanh có nhiều sân",
  },
  {
    key: "badminton-2",
    sport: "badminton",
    alt: "Sân cầu lông trong nhà trống, sàn xanh và lưới căng sẵn",
  },
  { key: "badminton-3", sport: "badminton", alt: "Vợt cầu lông và quả cầu trên mặt sân xanh" },
  {
    key: "badminton-4",
    sport: "badminton",
    alt: "Quả cầu lông trên mép lưới, phía sau là sân trong nhà",
  },
  {
    key: "badminton-5",
    sport: "badminton",
    alt: "Quả cầu lông nằm cạnh vạch trên sàn sân xanh",
  },
];

export const VENUE_IMAGE_KEYS: readonly string[] = VENUE_IMAGES.map((image) => image.key);

/** Bộ ảnh tối đa 4 ảnh (giống MAX_GALLERY_IMAGES của API). */
export const MAX_GALLERY_IMAGES = 4;

/** Kích thước gốc của mọi ảnh trong thư viện (16:10). */
export const VENUE_IMAGE_WIDTH = 1600;
export const VENUE_IMAGE_HEIGHT = 1000;

/**
 * Chất lượng nén (next/image) cho ảnh tải ưu tiên (ảnh bìa trang chi tiết, thẻ đầu tiên): ảnh này là
 * LCP trên điện thoại nên nén mạnh hơn mặc định 75 cho nhẹ (ảnh cỏ / sân nhiều chi tiết, khó nhận ra
 * khác biệt ở bề ngang điện thoại). Phải có trong `images.qualities` của next.config.ts.
 */
export const VENUE_PRIORITY_IMAGE_QUALITY = 60;

/** Tên nhóm ảnh theo môn, dùng làm tiêu đề nhóm trong bộ chọn ảnh. */
export const VENUE_IMAGE_SPORT_LABELS: Record<VenueImageSport, string> = {
  football: "Bóng đá mini",
  pickleball: "Pickleball",
  badminton: "Cầu lông",
};

const BY_KEY = new Map(VENUE_IMAGES.map((image) => [image.key, image]));

export const isVenueImageKey = (value: unknown): value is string =>
  typeof value === "string" && BY_KEY.has(value);

/** Ảnh trong thư viện theo key; key lạ (dữ liệu cũ) → undefined. */
export const venueImage = (key: string | null | undefined): VenueImage | undefined =>
  key ? BY_KEY.get(key) : undefined;

/** Đường dẫn ảnh trong public/: "football-1" → "/venues/football-1.webp". */
export const venueImageSrc = (key: string): string => `/venues/${key}.webp`;

/** Câu alt của ảnh; key lạ → câu chung. */
export const venueImageAlt = (key: string): string => BY_KEY.get(key)?.alt ?? "Ảnh cụm sân";

/** Tên file ảnh trong public/venues ("football-1.webp") có thuộc thư viện không (proxy.ts). */
export const isVenueImageFile = (fileName: string): boolean =>
  fileName.endsWith(".webp") && BY_KEY.has(fileName.slice(0, -".webp".length));
