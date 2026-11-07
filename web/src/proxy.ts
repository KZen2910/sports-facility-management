import { NextResponse, type NextRequest } from "next/server";
import { PATH_HEADER } from "@/lib/request-path";

// Next 16: file middleware.ts đổi tên thành proxy.ts.
// Chặn sớm trang cần đăng nhập khi không có cookie phiên (AC-05.1). Chỉ xem cookie có hay không,
// không tin nội dung của nó: layout từng khu vực hỏi lại API (getCurrentUser) và kiểm tra vai trò.
// Không import lib/auth.ts ở đây vì file đó dùng next/headers của server component.

const ACCESS_TOKEN_COOKIE = "access_token";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const currentPath = `${pathname}${search}`;

  if (!request.cookies.has(ACCESS_TOKEN_COOKIE)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", currentPath);
    return NextResponse.redirect(loginUrl);
  }

  // Layout không đọc được URL: chuyển qua header nội bộ, ghi đè giá trị client tự gửi (nếu có).
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, currentPath);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/account/:path*", "/booking/:path*", "/staff/:path*", "/admin/:path*"],
};
