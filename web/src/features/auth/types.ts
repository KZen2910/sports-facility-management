import { isRole, type Role } from "@/lib/roles";

export const GENDER_VALUES = ["MALE", "FEMALE", "OTHER", "UNDISCLOSED"] as const;
export type Gender = (typeof GENDER_VALUES)[number];

/**
 * Người đang đăng nhập (PublicUser của API, account-tabs 2.1; BR-14: không có mật khẩu / chuỗi băm).
 * birthDate là ngày lịch "YYYY-MM-DD"; avatarUrl / coverUrl là URL hiển thị hoặc null.
 */
export type CurrentUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  birthDate: string | null;
  gender: Gender | null;
  avatarUrl: string | null;
  coverUrl: string | null;
};

const isNullableString = (value: unknown): boolean =>
  value === undefined || value === null || typeof value === "string";

/**
 * Kiểm tra dữ liệu `/api/auth/me` trả về có đúng dạng không (dùng ở server trước khi tin). 4 trường
 * mới (birthDate, gender, avatarUrl, coverUrl) được phép thiếu (bản API cũ khi deploy lệch) và coi là
 * null; có mặt thì phải đúng kiểu.
 */
export function isCurrentUser(value: unknown): value is CurrentUser {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isNullableString(v.birthDate) &&
    isNullableString(v.avatarUrl) &&
    isNullableString(v.coverUrl) &&
    (v.gender === undefined ||
      v.gender === null ||
      (GENDER_VALUES as readonly unknown[]).includes(v.gender)) &&
    typeof v.id === "number" &&
    typeof v.name === "string" &&
    typeof v.email === "string" &&
    (v.phone === null || typeof v.phone === "string") &&
    isRole(v.role)
  );
}

/** Điền null cho 4 trường mới còn thiếu (bản API cũ), để phần còn lại của web luôn thấy đủ trường. */
export function withProfileDefaults(user: CurrentUser): CurrentUser {
  return {
    ...user,
    birthDate: user.birthDate ?? null,
    gender: user.gender ?? null,
    avatarUrl: user.avatarUrl ?? null,
    coverUrl: user.coverUrl ?? null,
  };
}
