// Danh sách liên kết nội bộ bot được phép đưa ra (BR-07). So khớp chính xác từng đường dẫn.

export const ALLOWED_HREFS = [
  "/venues",
  "/account/bookings",
  "/chinh-sach-huy-don",
  "/dieu-khoan-su-dung",
  "/chinh-sach-bao-mat",
  "/chinh-sach-bao-mat#lien-he",
  "/staff/scan",
  "/staff/tasks",
  "/staff/inbox",
  "/admin/pricing",
  "/admin/tasks",
] as const;

export type AllowedHref = (typeof ALLOWED_HREFS)[number];

export function isAllowedHref(value: unknown): value is AllowedHref {
  return typeof value === "string" && (ALLOWED_HREFS as readonly string[]).includes(value);
}
