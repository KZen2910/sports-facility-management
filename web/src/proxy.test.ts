import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { CLIENT_IP_HEADER, INTERNAL_KEY_HEADER } from "@/lib/internal-api";
import { PATH_HEADER } from "@/lib/request-path";
import { NextURL } from "next/dist/server/web/next-url";
import { getSiteUrl } from "@/lib/site";
import { config, proxy } from "./proxy";

/** Location tuyệt đối, origin đúng SITE_URL (TB-3, BUG-booking-01). */
function siteLocation(response: Response): URL {
  const raw = response.headers.get("location") ?? "";
  const location = new URL(raw); // ném nếu tương đối
  expect(location.origin).toBe(new URL(getSiteUrl()).origin);
  return location;
}

// TC-220 (AC-05.1, BR-12): trang cần đăng nhập mà không có cookie phiên → /login?next=<đường dẫn + query>.
// proxy chỉ xem có cookie hay không; nội dung cookie do layout hỏi lại API (TC-218, TC-219).

const request = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: cookie ? { cookie } : {},
  });

describe("proxy – chưa đăng nhập (TC-220)", () => {
  it.each([
    "/account",
    "/account/bookings",
    "/booking/new?courtId=1",
    "/staff",
    "/staff/tasks",
    "/admin",
    "/admin/pricing",
  ])("%s → /login?next=<đường dẫn + query>", (path) => {
    const response = proxy(request(path));
    expect(response.status).toBe(307);
    const location = siteLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe(path);
  });

  it("cookie khác tên không được coi là đăng nhập", () => {
    const response = proxy(request("/account", "session=abc; token=xyz"));
    expect(response.status).toBe(307);
  });
});

describe("proxy – có cookie phiên", () => {
  it("cho đi tiếp, không chuyển trang (kể cả cookie giả: layout sẽ hỏi API)", () => {
    const response = proxy(request("/account?tab=1", "access_token=forged"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
  });

  it("ghi đè header đường dẫn nội bộ mà client tự gửi (không cho giả next)", () => {
    const req = new NextRequest(new URL("/booking/new?courtId=1", "http://localhost:3000"), {
      headers: { cookie: "access_token=t", [PATH_HEADER]: "//evil.com" },
    });
    const response = proxy(req);
    // NextResponse.next({ request: { headers } }) chuyển header mới cho server qua x-middleware-request-*
    expect(response.headers.get(`x-middleware-request-${PATH_HEADER}`)).toBe(
      "/booking/new?courtId=1",
    );
  });
});

describe("proxy – phạm vi (matcher)", () => {
  it("4 khu vực cần đăng nhập, /api và chi tiết cụm sân; /, /venues, /login, /register không qua proxy", () => {
    expect(config.matcher).toEqual([
      "/account/:path*",
      "/booking/:path*",
      "/staff/:path*",
      "/admin/:path*",
      "/api/:path*",
      "/venues/:slug",
    ]);
  });

  // forgot-password-otp TC-1091 (Q8, AC-05.5): người đã đăng nhập vào /forgot-password không bị redirect
  // vì trang không nằm trong matcher của proxy (trang này vẫn dùng được khi đang đăng nhập).
  it("TC-1091: /forgot-password không khớp matcher nào (không bị proxy chặn / redirect)", () => {
    const toRegex = (pattern: string) =>
      new RegExp(`^${pattern.replace(/:path\*/g, ".*").replace(/:slug/g, "[^/]+")}$`);
    const covered = config.matcher.some((pattern) => toRegex(pattern).test("/forgot-password"));
    expect(covered).toBe(false);
  });
});

// CAO-1: request từ trình duyệt tới /api/* đi qua rewrites sang API. proxy xoá header nội bộ do client
// tự gửi rồi đặt lại khoá + IP người dùng. Header request đã sửa được Next chuyển tiếp qua
// x-middleware-override-headers (danh sách header giữ lại) và x-middleware-request-<tên>.
describe("proxy – /api/* (CAO-1)", () => {
  // Khoá sinh ngẫu nhiên mỗi lần chạy, không ghi cứng chuỗi giống secret (gitleaks).
  const realKey = randomBytes(32).toString("hex");
  const forgedKey = randomBytes(32).toString("hex");

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const apiRequest = (headers: Record<string, string>) =>
    new NextRequest(new URL("/api/auth/login", "http://localhost:3000"), {
      method: "POST",
      headers,
    });

  const forwarded = (response: Response, name: string) =>
    response.headers.get(`x-middleware-request-${name}`);
  const keptHeaders = (response: Response) =>
    (response.headers.get("x-middleware-override-headers") ?? "").split(",");

  it("không chặn đăng nhập: không cookie vẫn đi tiếp tới API (API tự trả 401)", () => {
    const response = proxy(apiRequest({}));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("có khoá: ghi đè khoá và IP giả do client gửi bằng giá trị server tính", () => {
    vi.stubEnv("INTERNAL_API_KEY", realKey);
    const response = proxy(
      apiRequest({
        [INTERNAL_KEY_HEADER]: forgedKey,
        [CLIENT_IP_HEADER]: "6.6.6.6",
        "x-forwarded-for": " 203.0.113.7 , 10.0.0.1",
      }),
    );
    expect(forwarded(response, INTERNAL_KEY_HEADER)).toBe(realKey);
    expect(forwarded(response, CLIENT_IP_HEADER)).toBe("203.0.113.7");
  });

  it("có khoá, không có x-forwarded-for → dùng x-real-ip", () => {
    vi.stubEnv("INTERNAL_API_KEY", realKey);
    const response = proxy(apiRequest({ "x-real-ip": "198.51.100.4" }));
    expect(forwarded(response, CLIENT_IP_HEADER)).toBe("198.51.100.4");
  });

  it("TH-1: có khoá, không biết IP → không gửi khoá, xoá cả khoá và x-client-ip giả", () => {
    vi.stubEnv("INTERNAL_API_KEY", realKey);
    const response = proxy(
      apiRequest({ [INTERNAL_KEY_HEADER]: forgedKey, [CLIENT_IP_HEADER]: "6.6.6.6" }),
    );
    expect(response.status).toBe(200);
    expect(keptHeaders(response)).not.toContain(INTERNAL_KEY_HEADER);
    expect(keptHeaders(response)).not.toContain(CLIENT_IP_HEADER);
    expect(forwarded(response, INTERNAL_KEY_HEADER)).toBeNull();
    expect(forwarded(response, CLIENT_IP_HEADER)).toBeNull();
  });

  it("không có khoá (máy dev, CI): xoá cả hai header client tự gửi, không thêm gì", () => {
    vi.stubEnv("INTERNAL_API_KEY", "");
    const response = proxy(
      apiRequest({
        [INTERNAL_KEY_HEADER]: forgedKey,
        [CLIENT_IP_HEADER]: "6.6.6.6",
        "x-forwarded-for": "203.0.113.7",
      }),
    );
    expect(keptHeaders(response)).not.toContain(INTERNAL_KEY_HEADER);
    expect(keptHeaders(response)).not.toContain(CLIENT_IP_HEADER);
    expect(forwarded(response, INTERNAL_KEY_HEADER)).toBeNull();
    expect(forwarded(response, CLIENT_IP_HEADER)).toBeNull();
  });

  it("chỉ /api và /api/... là đường dẫn API; /apix vẫn coi là trang (bị chặn đăng nhập)", () => {
    expect(proxy(request("/api")).status).toBe(200);
    expect(proxy(request("/apix")).status).toBe(307);
  });
});

describe("proxy – URL chuyển trang (THẤP-3)", () => {
  it("Location trên origin SITE_URL (TB-3), bỏ query cũ khỏi /login", () => {
    const response = proxy(request("/admin/pricing?court=2&next=//evil.com"));
    const location = siteLocation(response);
    expect(location.pathname).toBe("/login");
    expect([...location.searchParams.keys()]).toEqual(["next"]);
    expect(location.searchParams.get("next")).toBe("/admin/pricing?court=2&next=//evil.com");
  });
});

// BUG-01 (TC-137): slug sai định dạng không được chạm route ISR /venues/[slug] (Next ghi file cache
// theo slug; ổ đĩa không phân biệt hoa thường thì "/venues/ABC" 404 đè lên "/venues/abc").
describe("proxy – /venues/<slug> (BUG-01)", () => {
  const rewriteTarget = (response: Response) => response.headers.get("x-middleware-rewrite");

  it.each(["nha-thi-dau-binh-minh", "abc", "san-1", "a".repeat(100)])(
    "slug hợp lệ %s → đi tiếp, không chuyển, không rewrite, không đòi đăng nhập",
    (slug) => {
      const response = proxy(request(`/venues/${slug}?date=2026-11-12`));
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      expect(rewriteTarget(response)).toBeNull();
      expect(response.headers.get("x-middleware-next")).toBe("1");
    },
  );

  it("ảnh thư viện /venues/<key>.webp → đi tiếp (Next trả file tĩnh), không rewrite 404", () => {
    const response = proxy(request("/venues/football-1.webp"));
    expect(response.status).toBe(200);
    expect(rewriteTarget(response)).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it.each(["football-9.webp", "Football-1.webp", "CREDITS.md"])(
    "file khác thư viện %s → rewrite sang 404",
    (name) => {
      const response = proxy(request(`/venues/${name}`));
      expect(new URL(rewriteTarget(response) ?? "").pathname).toBe("/venues/_");
    },
  );

  it("chỉ khác hoa thường → 308 về chữ thường, giữ query", () => {
    const response = proxy(request("/venues/Nha-Thi-Dau-Binh-Minh?date=2026-11-12"));
    expect(response.status).toBe(308);
    const location = siteLocation(response);
    expect(location.pathname).toBe("/venues/nha-thi-dau-binh-minh");
    expect(location.search).toBe("?date=2026-11-12");
  });

  it.each([
    "ab",
    "a".repeat(101),
    "san_1",
    "san--1",
    "-san",
    "san-",
    "s%C3%A2n-1",
    "S%C3%A2n-1",
    "san.1",
    "_",
  ])("sai định dạng %s → rewrite sang trang 404 cố định, không chuyển hướng", (slug) => {
    const response = proxy(request(`/venues/${slug}?x=1`));
    expect(response.headers.get("location")).toBeNull();
    const target = new URL(rewriteTarget(response) ?? "");
    expect(target.pathname).toBe("/venues/_");
    expect(target.search).toBe("");
  });
});

// TB-3: Location không lấy origin từ Host / X-Forwarded-Host do client gửi, mà từ SITE_URL.
describe("proxy – Location theo SITE_URL (TB-3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // URL của request cũng mang host giả: ở máy chủ thật nextUrl dựng từ header Host
  const forgedHost = (path: string) =>
    new NextRequest(new URL(path, "http://evil.example"), {
      headers: { host: "evil.example", "x-forwarded-host": "evil.example" },
    });

  it.each([
    ["/venues/ABC-def?date=2026-11-12", 308, "/venues/abc-def?date=2026-11-12"],
    ["/admin?x=1", 307, "/login?next=%2Fadmin%3Fx%3D1"],
  ])("%s → %i, Location %s trên origin SITE_URL", (path, status, location) => {
    vi.stubEnv("SITE_URL", "https://datsan.example.com");
    const response = proxy(forgedHost(path));
    expect(response.status).toBe(status);
    expect(response.headers.get("location")).toBe(`https://datsan.example.com${location}`);
  });

  it("thiếu SITE_URL → mặc định http://localhost:3000, không bao giờ host của request", () => {
    vi.stubEnv("SITE_URL", "");
    const response = proxy(forgedHost("/account"));
    expect(new URL(response.headers.get("location") ?? "").origin).toBe("http://localhost:3000");
  });
});

// BUG-booking-01 (hồi quy của 3c520df): Next 16 đọc Location của proxy bằng
// `new NextURL(location, { headers, nextConfig })` KHÔNG có base (server/web/adapter.js). Location
// tương đối làm hàm này ném "Invalid URL" → mọi trang riêng tư trả 500 khi chưa đăng nhập.
describe("proxy – Location đọc được bằng NextURL như adapter của Next (BUG-booking-01)", () => {
  it.each([
    "/account",
    "/booking/new?courtId=4&date=2026-11-13&start=18:00&duration=90",
    "/venues/San-The-Thao-Anh-Duong",
  ])("%s", (path) => {
    const req = request(path);
    const response = proxy(req);
    const raw = response.headers.get("location") ?? "";
    expect(() => new NextURL(raw, { headers: Object.fromEntries(req.headers) })).not.toThrow();
  });
});

describe("proxy – GET /api/auth/me khi chưa đăng nhập (bước 14)", () => {
  const meRequest = (init: { method?: string; cookie?: string } = {}) =>
    new NextRequest(new URL("/api/auth/me", "http://localhost:3000"), {
      method: init.method ?? "GET",
      headers: init.cookie ? { cookie: init.cookie } : {},
    });

  it("không cookie phiên → 200 { data: null }, no-store, không chuyển tới API", async () => {
    const response = proxy(meRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-middleware-next")).toBeNull();
    await expect(response.json()).resolves.toEqual({ data: null });
  });

  it("có cookie phiên (kể cả giả) → chuyển tới API như cũ", () => {
    const response = proxy(meRequest({ cookie: "access_token=gia" }));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("cookie khác tên vẫn coi là chưa đăng nhập; phương thức khác GET hoặc đường dẫn khác không bị chặn", async () => {
    await expect(proxy(meRequest({ cookie: "theme=dark" })).json()).resolves.toEqual({
      data: null,
    });
    expect(proxy(meRequest({ method: "POST" })).headers.get("x-middleware-next")).toBe("1");
    const other = new NextRequest(new URL("/api/auth/me/x", "http://localhost:3000"));
    expect(proxy(other).headers.get("x-middleware-next")).toBe("1");
  });
});
