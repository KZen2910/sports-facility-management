import { MAX_GALLERY_IMAGES, type VenueImages } from "@/lib/venue-images";
import { ApiError, isApiError } from "@/lib/api";

// Quy tắc chọn ảnh của form cụm sân (ui-polish design-api): ảnh bìa là một ảnh hoặc không có; bộ ảnh
// tối đa 4 ảnh, không trùng, không chứa ảnh bìa. Hàm thuần, có test.

/** Chọn ảnh bìa (null = không dùng ảnh bìa). Ảnh vừa chọn đang nằm trong bộ ảnh thì bị bỏ khỏi bộ ảnh. */
export function selectCover(images: VenueImages, key: string | null): VenueImages {
  return {
    coverImage: key,
    gallery: key === null ? images.gallery : images.gallery.filter((k) => k !== key),
  };
}

/**
 * Thêm / bỏ một ảnh khỏi bộ ảnh. Không thêm ảnh bìa, không thêm khi đã đủ 4 ảnh (trả lại nguyên
 * trạng thái cũ). Thứ tự giữ theo thứ tự chọn.
 */
export function toggleGalleryImage(images: VenueImages, key: string): VenueImages {
  if (images.gallery.includes(key)) {
    return { ...images, gallery: images.gallery.filter((k) => k !== key) };
  }
  if (key === images.coverImage || images.gallery.length >= MAX_GALLERY_IMAGES) return images;
  return { ...images, gallery: [...images.gallery, key] };
}

export const isGalleryFull = (gallery: readonly string[]): boolean =>
  gallery.length >= MAX_GALLERY_IMAGES;

/**
 * 400 của API báo lỗi từng ảnh ở ô `gallery.<i>`: gộp về ô `gallery` để hiện dưới bộ chọn ảnh
 * (toFormError chỉ nhận đúng tên ô của form). Lỗi khác giữ nguyên.
 */
export function withImageFieldErrors(error: unknown): unknown {
  if (!isApiError(error) || !Array.isArray(error.details)) return error;
  const details = error.details.map((item: unknown) => {
    if (typeof item !== "object" || item === null) return item;
    const { field } = item as { field?: unknown };
    return typeof field === "string" && /^gallery\.\d+$/.test(field)
      ? { ...item, field: "gallery" }
      : item;
  });
  return new ApiError(error.status, error.code, error.message, details);
}
