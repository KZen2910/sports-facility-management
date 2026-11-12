// Hằng số và kiểm tra đơn giản của cụm sân, KHÔNG import Zod: dùng được ở proxy.ts và client component
// của trang công khai mà không kéo Zod vào JS ban đầu (Lighthouse Mobile, BUG-03 venue-browse).
// validation/venues.ts xuất lại các tên này cho code cũ.

/** Giới hạn kiểu INT của MySQL: mã lớn hơn không thể tồn tại (giống MAX_INT_ID của API). */
export const MAX_INT_ID = 2_147_483_647;

/** Số trang tối đa của danh sách (giống MAX_PAGE của API). */
export const MAX_PAGE = 10_000;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Slug có thể là của một cụm sân: đúng SLUG_PATTERN, dài 3–100 ký tự (giống schema của API). */
export const isVenueSlug = (slug: string): boolean =>
  slug.length >= 3 && slug.length <= 100 && SLUG_PATTERN.test(slug);
