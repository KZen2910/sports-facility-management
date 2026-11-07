import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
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
  it("chỉ chặn 4 khu vực cần đăng nhập; trang công khai, /login, /register không qua proxy", () => {
    expect(config.matcher).toEqual([
      "/account/:path*",
      "/booking/:path*",
      "/staff/:path*",
      "/admin/:path*",
    ]);
  });
});
