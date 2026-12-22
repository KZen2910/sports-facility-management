import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { securityHeaders } from "./security-headers";

// admin-bookings T-1: Referrer-Policy same-origin cho khu Quản lý.

describe("securityHeaders", () => {
  it("/admin/:path* có Referrer-Policy: same-origin", () => {
    const rule = securityHeaders().find((r) => r.source === "/admin/:path*");
    expect(rule?.headers).toContainEqual({ key: "Referrer-Policy", value: "same-origin" });
  });

  it("TC-435 /themes/:path* production: cache 1 năm, immutable", () => {
    const rule = securityHeaders("production").find((r) => r.source === "/themes/:path*");
    expect(rule?.headers).toContainEqual({
      key: "Cache-Control",
      value: "public, max-age=31536000, immutable",
    });
  });

  it.each(["development", "test", undefined])(
    "/themes/:path* %j: no-cache (không giữ CSS cũ khi dev)",
    (env) => {
      const rule = securityHeaders(env).find((r) => r.source === "/themes/:path*");
      expect(rule?.headers).toContainEqual({
        key: "Cache-Control",
        value: "no-cache, no-store, must-revalidate",
      });
    },
  );

  it("next.config.ts trả đúng danh sách này trong headers()", async () => {
    expect(nextConfig.headers).toBeTypeOf("function");
    expect(await nextConfig.headers?.()).toEqual(securityHeaders());
  });
});
