import { NextResponse, type NextRequest } from "next/server";
import { CLIENT_IP_HEADER, INTERNAL_KEY_HEADER, browserProxyHeaders } from "@/lib/internal-api";
import { PATH_HEADER } from "@/lib/request-path";
import { getSiteUrl } from "@/lib/site";
import { ACCESS_TOKEN_COOKIE } from "@/lib/session-cookie";
import { isVenueSlug } from "@/lib/validation/venue-rules";
import { isVenueImageFile } from "@/lib/venue-images";

// Next 16: file middleware.ts đổi tên thành proxy.ts. Ba việc:
// 1. /api/*: trước khi rewrites (next.config.ts) chuyển tiếp sang API, xoá header nội bộ do client tự
//    gửi rồi đặt lại khoá + IP người dùng (CAO-1); không biết IP thì không gửi khoá (TH-1). Không chặn
//    đăng nhập ở đây: API tự kiểm tra.
// 2. /venues/<slug> (BUG-01): slug sai định dạng không được chạm route ISR, nếu không Next ghi file
//    cache theo slug đó (ổ đĩa không phân biệt hoa thường: "/venues/ABC" 404 đè lên "/venues/abc").
//    Chỉ khác hoa thường → 308 về chữ thường (slug luôn chữ thường, một URL duy nhất cho SEO). Sai
//    kiểu khác → rewrite sang một slug cố định sai định dạng: trang 404 của cụm sân (HTTP 404,
//    noindex), getVenue trả null mà không gọi API, cả web chỉ có đúng một mục cache 404 như vậy.
// 3. Trang cần đăng nhập: chặn sớm khi không có cookie phiên (AC-05.1). Chỉ xem cookie có hay không,
//    không tin nội dung của nó: layout / page hỏi lại API (getCurrentUser) và kiểm tra vai trò.
// Không import lib/auth.ts ở đây vì file đó dùng next/headers của server component.

const isApiPath = (pathname: string) => pathname === "/api" || pathname.startsWith("/api/");

function forwardToApi(request: NextRequest) {
  const headers = new Headers(request.headers);
  // Client không được tự gửi khoá hay IP giả: luôn xoá, chỉ đặt lại giá trị do server tính.
  headers.delete(INTERNAL_KEY_HEADER);
  headers.delete(CLIENT_IP_HEADER);
  for (const [name, value] of Object.entries(browserProxyHeaders(request.headers))) {
    headers.set(name, value);
  }
  // Header request đã sửa được chuyển tiếp cả tới đích của rewrites (tài liệu proxy.md của Next).
  return NextResponse.next({ request: { headers } });
}

const VENUE_DETAIL_PATH = /^\/venues\/([^/]+)$/;

/** Đích rewrite của slug sai định dạng: có "_" nên không bao giờ là slug thật (getVenue → null). */
const INVALID_SLUG_PATH = "/venues/_";

/**
 * Chuyển hướng tới `path` trên origin của SITE_URL (TB-3): KHÔNG dựng origin từ Host /
 * X-Forwarded-Host của request (client tự gửi được). Next 16 đọc Location của proxy bằng
 * `new NextURL(location)` không có base, nên Location tương đối làm request lỗi 500 (BUG-booking-01);
 * phải là URL tuyệt đối. Khi SITE_URL trùng host đang mở, Next tự rút lại thành đường dẫn tương đối.
 * `path` luôn bắt đầu bằng "/" và do proxy tự dựng (không phải "//…").
 */
function redirectTo(path: string, status: 307 | 308) {
  return NextResponse.redirect(new URL(path, getSiteUrl()), status);
}

function guardVenueSlug(request: NextRequest, slug: string) {
  // Ảnh thư viện public/venues/<key>.webp (ui-polish) trùng mẫu /venues/:slug: cho đi tiếp để Next trả
  // file tĩnh. Chỉ đúng 15 tên file trong thư viện; tên .webp khác vẫn rewrite sang 404 như slug sai.
  if (isVenueSlug(slug) || isVenueImageFile(slug)) return NextResponse.next();
  const lower = slug.toLowerCase();
  if (isVenueSlug(lower)) return redirectTo(`/venues/${lower}${request.nextUrl.search}`, 308);
  const url = request.nextUrl.clone();
  url.pathname = INVALID_SLUG_PATH;
  url.search = "";
  return NextResponse.rewrite(url);
}

const ME_PATH = "/api/auth/me";

/**
 * Bước 14 (Lighthouse Best Practices): header gọi GET /api/auth/me ở mọi trang; khách chưa đăng nhập
 * nhận 401 và trình duyệt ghi lỗi đỏ vào console. Không có cookie phiên thì chắc chắn chưa đăng nhập
 * (API cũng trả 401), nên trả luôn `{ data: null }` 200 ở đây: không lỗi console, bớt một vòng gọi
 * API. Có cookie (kể cả cookie giả / hết hạn) vẫn chuyển tới API như cũ. Server (lib/auth.ts) gọi
 * thẳng API, không qua đây.
 */
function isAnonymousMe(request: NextRequest): boolean {
  return (
    request.method === "GET" &&
    request.nextUrl.pathname === ME_PATH &&
    !request.cookies.has(ACCESS_TOKEN_COOKIE)
  );
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isAnonymousMe(request)) {
    return NextResponse.json({ data: null }, { headers: { "Cache-Control": "no-store" } });
  }
  if (isApiPath(pathname)) return forwardToApi(request);
  const venue = VENUE_DETAIL_PATH.exec(pathname);
  if (venue) return guardVenueSlug(request, venue[1]);

  const currentPath = `${pathname}${search}`;
  if (!request.cookies.has(ACCESS_TOKEN_COOKIE)) {
    // Origin theo SITE_URL (TB-3), next là đường dẫn + query hiện tại (đã mã hoá).
    return redirectTo(`/login?${new URLSearchParams({ next: currentPath })}`, 307);
  }

  // Layout không đọc được URL: chuyển qua header nội bộ, ghi đè giá trị client tự gửi (nếu có).
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, currentPath);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/account/:path*",
    "/booking/:path*",
    "/staff/:path*",
    "/admin/:path*",
    "/api/:path*",
    "/venues/:slug",
  ],
};
