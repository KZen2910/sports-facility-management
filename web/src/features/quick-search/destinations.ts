import type { Role } from "@/lib/roles";
import type { BookingHit, PersonHit, VenueHit } from "./types";

// Đích của Enter ở từng loại kết quả (design ux-power 4.2). Mọi đích là trang có sẵn đọc tham số từ URL
// (FE-11); quyền thật vẫn do API kiểm khi trang tải.

type SearchRole = Extract<Role, "ADMIN" | "STAFF">;

const query = (q: string): string => encodeURIComponent(q);

export const bookingHref = (role: SearchRole, hit: Pick<BookingHit, "id" | "venue">): string =>
  role === "ADMIN"
    ? `/admin/bookings?bookingId=${hit.id}`
    : `/staff?venue=${query(hit.venue.slug)}&bookingId=${hit.id}`;

export const customerHref = (hit: Pick<PersonHit, "id">): string =>
  `/admin/customers?customerId=${hit.id}`;

export const venueHref = (role: SearchRole, hit: Pick<VenueHit, "id" | "slug">): string =>
  role === "ADMIN" ? `/admin/venues/${hit.id}` : `/staff?venue=${query(hit.slug)}`;

/** "Xem tất cả kết quả" của từng nhóm: trang danh sách có sẵn, điền sẵn ô tìm bằng chuỗi đã gõ. */
export const seeAllHref = (group: "customers" | "staff" | "venues", q: string): string =>
  `/admin/${group}?q=${query(q)}`;

/**
 * /admin/staff chưa mở được từng người theo mã: dòng Nhân viên dẫn tới danh sách đã lọc bằng chuỗi vừa gõ.
 * Chuỗi gõ có thể là SĐT / email nên CHỈ dùng để điều hướng, không bao giờ lưu vào "Gần đây" (dùng
 * STAFF_RECENT_HREF).
 */
export const STAFF_RECENT_HREF = "/admin/staff";
