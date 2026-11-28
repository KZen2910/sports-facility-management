// Gợi ý đường dẫn (slug) từ tên cụm sân (BR-03, Q1): bỏ dấu tiếng Việt, "đ" → "d", chữ thường,
// ký tự khác chữ / số thành "-", gộp nhiều "-", không có "-" ở hai đầu, tối đa 100 ký tự.
// Kết quả rỗng (ví dụ tên chỉ gồm ký tự đặc biệt) để người dùng tự nhập.
import { foldVietnamese } from "./text";

export const SLUG_MAX_LENGTH = 100;

export function slugify(input: string): string {
  const slug = foldVietnamese(input).replace(/ /g, "-");
  return slug.slice(0, SLUG_MAX_LENGTH).replace(/-+$/, "");
}
