import { isRole, type Role } from "@/lib/roles";

/** Người đang đăng nhập, đúng 5 trường API trả về (BR-14: không có mật khẩu / chuỗi băm). */
export type CurrentUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
};

/** Kiểm tra dữ liệu `/api/auth/me` trả về có đúng dạng không (dùng ở server trước khi tin). */
export function isCurrentUser(value: unknown): value is CurrentUser {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "number" &&
    typeof v.name === "string" &&
    typeof v.email === "string" &&
    (v.phone === null || typeof v.phone === "string") &&
    isRole(v.role)
  );
}
