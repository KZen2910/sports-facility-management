// Không import next/headers ở đây: proxy.ts (chạy trước khi render) và lib/auth.ts (server component)
// cùng dùng hằng này.

/** Tên cookie phiên do API đặt (httpOnly, BR-07). */
export const ACCESS_TOKEN_COOKIE = "access_token";
