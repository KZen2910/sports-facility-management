import { cookies } from "next/headers";
import { cache } from "react";
import { isCurrentUser, type CurrentUser } from "@/features/auth/types";

// Chỉ dùng ở server (layout, page). Trình duyệt gọi /api/auth/me qua hook useMe.

/** Tên cookie phiên do API đặt (httpOnly, BR-07). */
export const ACCESS_TOKEN_COOKIE = "access_token";

const apiUrl = (process.env.API_URL ?? "http://localhost:5000").replace(/\/+$/, "");

/**
 * Người đang đăng nhập, hỏi thẳng API (không tự giải mã token: API kiểm tra chữ ký, hạn
 * và tài khoản còn tồn tại, BR-18). Không có cookie hoặc API trả 401 → null.
 * Lỗi khác (API không chạy, 5xx) thì ném lỗi để error.tsx hiện nút thử lại.
 * `cache` của React: layout và page trong cùng một request chỉ gọi API một lần.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) return null;

  const response = await fetch(`${apiUrl}/api/auth/me`, {
    // Chỉ chuyển tiếp cookie phiên, không gửi kèm cookie khác của trình duyệt.
    headers: { cookie: `${ACCESS_TOKEN_COOKIE}=${token}`, accept: "application/json" },
    cache: "no-store",
  });
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new Error(`Không lấy được thông tin đăng nhập (HTTP ${response.status})`);
  }

  const body = (await response.json()) as { data?: unknown };
  if (!isCurrentUser(body.data)) throw new Error("Dữ liệu người dùng không đúng định dạng");
  return body.data;
});
