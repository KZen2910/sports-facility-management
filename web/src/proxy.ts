import { NextResponse, type NextRequest } from "next/server";
import { CLIENT_IP_HEADER, INTERNAL_KEY_HEADER, internalApiHeaders } from "@/lib/internal-api";
import { PATH_HEADER } from "@/lib/request-path";
import { ACCESS_TOKEN_COOKIE } from "@/lib/session-cookie";

// Next 16: file middleware.ts đổi tên thành proxy.ts. Hai việc:
// 1. /api/*: trước khi rewrites (next.config.ts) chuyển tiếp sang API, xoá header nội bộ do client tự
//    gửi rồi đặt lại khoá + IP người dùng (CAO-1). Không chặn đăng nhập ở đây: API tự kiểm tra.
// 2. Trang cần đăng nhập: chặn sớm khi không có cookie phiên (AC-05.1). Chỉ xem cookie có hay không,
//    không tin nội dung của nó: layout / page hỏi lại API (getCurrentUser) và kiểm tra vai trò.
// Không import lib/auth.ts ở đây vì file đó dùng next/headers của server component.

const isApiPath = (pathname: string) => pathname === "/api" || pathname.startsWith("/api/");

function forwardToApi(request: NextRequest) {
  const headers = new Headers(request.headers);
  // Client không được tự gửi khoá hay IP giả: luôn xoá, chỉ đặt lại giá trị do server tính.
  headers.delete(INTERNAL_KEY_HEADER);
  headers.delete(CLIENT_IP_HEADER);
  for (const [name, value] of Object.entries(internalApiHeaders(request.headers))) {
    headers.set(name, value);
  }
  // Header request đã sửa được chuyển tiếp cả tới đích của rewrites (tài liệu proxy.md của Next).
  return NextResponse.next({ request: { headers } });
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isApiPath(pathname)) return forwardToApi(request);

  const currentPath = `${pathname}${search}`;
  if (!request.cookies.has(ACCESS_TOKEN_COOKIE)) {
    // Dựng từ nextUrl (đã chuẩn hoá theo cấu hình Next) thay vì ghép chuỗi với Host header thô.
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", currentPath);
    return NextResponse.redirect(loginUrl);
  }

  // Layout không đọc được URL: chuyển qua header nội bộ, ghi đè giá trị client tự gửi (nếu có).
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, currentPath);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/account/:path*", "/booking/:path*", "/staff/:path*", "/admin/:path*", "/api/:path*"],
};
