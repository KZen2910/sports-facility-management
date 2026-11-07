import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { CLIENT_IP_HEADER, INTERNAL_KEY_HEADER } from "@/lib/internal-api";
import { PATH_HEADER } from "@/lib/request-path";
import { config, proxy } from "./proxy";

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
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin).toBe("http://localhost:3000");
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
  it("4 khu vực cần đăng nhập và /api; trang công khai, /login, /register không qua proxy", () => {
    expect(config.matcher).toEqual([
      "/account/:path*",
      "/booking/:path*",
      "/staff/:path*",
      "/admin/:path*",
      "/api/:path*",
    ]);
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

  it("có khoá, không biết IP → gửi khoá, xoá x-client-ip giả", () => {
    vi.stubEnv("INTERNAL_API_KEY", realKey);
    const response = proxy(apiRequest({ [CLIENT_IP_HEADER]: "6.6.6.6" }));
    expect(forwarded(response, INTERNAL_KEY_HEADER)).toBe(realKey);
    expect(keptHeaders(response)).not.toContain(CLIENT_IP_HEADER);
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
  it("dựng từ nextUrl, giữ origin của request, bỏ query cũ khỏi /login", () => {
    const response = proxy(request("/admin/pricing?court=2&next=//evil.com"));
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin).toBe("http://localhost:3000");
    expect(location.pathname).toBe("/login");
    expect([...location.searchParams.keys()]).toEqual(["next"]);
    expect(location.searchParams.get("next")).toBe("/admin/pricing?court=2&next=//evil.com");
  });
});
