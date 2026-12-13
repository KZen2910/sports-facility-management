import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { isCurrentUser, withProfileDefaults, type CurrentUser } from "@/features/auth/types";
import { ApiError, TOO_MANY_REQUESTS } from "./api";
import { resolveApiUrl } from "./env-config";
import { browserProxyHeaders } from "./internal-api";
import { ACCESS_TOKEN_COOKIE } from "./session-cookie";

// Chỉ dùng ở server (layout, page). Trình duyệt gọi /api/auth/me qua hook useMe.

const apiUrl = resolveApiUrl(process.env);

/**
 * Người đang đăng nhập, hỏi thẳng API (không tự giải mã token: API kiểm tra chữ ký, hạn
 * và tài khoản còn tồn tại, BR-18). Không có cookie hoặc API trả 401 → null.
 * API trả 429 → ném ApiError mã TOO_MANY_REQUESTS (getAreaAccess đổi thành trạng thái "busy").
 * Lỗi khác (API không chạy, 5xx) thì ném lỗi để error.tsx hiện nút thử lại.
 * `cache` của React: layout và page trong cùng một request chỉ gọi API một lần.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) return null;

  const response = await fetch(`${apiUrl}/api/auth/me`, {
    headers: {
      // Chỉ chuyển tiếp cookie phiên, không gửi kèm cookie khác của trình duyệt.
      cookie: `${ACCESS_TOKEN_COOKIE}=${token}`,
      accept: "application/json",
      // Khoá nội bộ + IP người dùng để API đếm rate limit đúng người (CAO-1). Đây là request của
      // trình duyệt: không biết IP thì không gửi khoá (TH-1, không lọt vào hạn mức internal-render).
      ...browserProxyHeaders(await headers()),
    },
    cache: "no-store",
  });
  if (response.status === 401) return null;
  if (response.status === 429) {
    throw new ApiError(429, TOO_MANY_REQUESTS, "API từ chối vì quá nhiều request");
  }
  if (!response.ok) {
    throw new Error(`Không lấy được thông tin đăng nhập (HTTP ${response.status})`);
  }

  const body = (await response.json()) as { data?: unknown };
  if (!isCurrentUser(body.data)) throw new Error("Dữ liệu người dùng không đúng định dạng");
  return withProfileDefaults(body.data);
});
