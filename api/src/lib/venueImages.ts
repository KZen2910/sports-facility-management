import { z } from "zod";

// Thư viện ảnh cụm sân (ui-polish design-api.md): MỘT nguồn sự thật cho danh sách key hợp lệ.
// File ảnh nằm ở web/public/venues/<key>.webp (ảnh Unsplash, ghi nguồn ở web). Admin chỉ chọn
// key trong danh sách này, không tải ảnh lên. DB lưu key (không lưu URL) để đổi nơi chứa ảnh
// không phải sửa dữ liệu.

export const VENUE_IMAGE_SPORTS = ["football", "pickleball", "badminton"] as const;
export type VenueImageSport = (typeof VENUE_IMAGE_SPORTS)[number];

const IMAGES_PER_SPORT = 5;

export const VENUE_IMAGE_KEYS = VENUE_IMAGE_SPORTS.flatMap((sport) =>
  Array.from({ length: IMAGES_PER_SPORT }, (_, i) => `${sport}-${i + 1}`),
) as readonly string[];

export const MAX_GALLERY_IMAGES = 4;

export const VENUE_IMAGE_MESSAGES = {
  coverInvalid: "Ảnh bìa không có trong thư viện ảnh",
  galleryInvalid: "Bộ ảnh phải là danh sách ảnh trong thư viện",
  galleryItemInvalid: "Ảnh không có trong thư viện ảnh",
  galleryTooMany: `Bộ ảnh tối đa ${MAX_GALLERY_IMAGES} ảnh`,
  galleryDuplicate: "Bộ ảnh có ảnh bị trùng",
  galleryHasCover: "Bộ ảnh không được chứa ảnh bìa",
} as const;

const KEY_SET = new Set<string>(VENUE_IMAGE_KEYS);

export const isVenueImageKey = (value: unknown): value is string =>
  typeof value === "string" && KEY_SET.has(value);

// Ảnh bìa: key trong thư viện hoặc null (bỏ ảnh). Thiếu trường xử lý ở schema dùng nó.
export const coverImageSchema = z
  .string({ error: VENUE_IMAGE_MESSAGES.coverInvalid })
  .refine((v) => KEY_SET.has(v), VENUE_IMAGE_MESSAGES.coverInvalid)
  .nullable();

// Bộ ảnh: mảng key trong thư viện, tối đa 4, không trùng. [] = bỏ hết.
export const gallerySchema = z
  .array(
    z
      .string({ error: VENUE_IMAGE_MESSAGES.galleryItemInvalid })
      .refine((v) => KEY_SET.has(v), VENUE_IMAGE_MESSAGES.galleryItemInvalid),
    { error: VENUE_IMAGE_MESSAGES.galleryInvalid },
  )
  // pipe: sai kiểu (chuỗi "football-1") dừng ở câu "phải là danh sách", không báo thêm độ dài
  .pipe(
    z
      .array(z.string())
      .max(MAX_GALLERY_IMAGES, VENUE_IMAGE_MESSAGES.galleryTooMany)
      .refine((v) => new Set(v).size === v.length, VENUE_IMAGE_MESSAGES.galleryDuplicate),
  );

// Bộ ảnh không chứa ảnh bìa. Trả true khi hợp lệ.
export const galleryExcludesCover = (cover: string | null | undefined, gallery: string[]) =>
  !cover || !gallery.includes(cover);

// Đọc cột JSON `gallery` an toàn: chỉ giữ key còn trong thư viện (dữ liệu cũ / sửa tay trong DB
// không làm hỏng response), luôn trả mảng. Nhận cả chuỗi JSON (cột JSON đọc qua $queryRaw).
export const readGallery = (value: unknown): string[] => {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.filter(isVenueImageKey))].slice(0, MAX_GALLERY_IMAGES);
};

// Đọc cột `cover_image`: key không còn trong thư viện → null.
export const readCoverImage = (value: string | null): string | null =>
  isVenueImageKey(value) ? value : null;

export type VenueImages = { coverImage: string | null; gallery: string[] };

export const toVenueImages = (row: {
  coverImage: string | null;
  gallery: unknown;
}): VenueImages => {
  const coverImage = readCoverImage(row.coverImage);
  return {
    coverImage,
    gallery: readGallery(row.gallery).filter((k) => k !== coverImage),
  };
};
