import { describe, expect, it } from "vitest";
import { buildCsp, sentryOrigin } from "./csp";
import { securityHeaders } from "./security-headers";

const prod = { NODE_ENV: "production", SITE_URL: "https://datsan.example.com" };

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d === name || d.startsWith(`${name} `))
    ?.split(" ")
    .slice(1) ?? null;

describe("buildCsp", () => {
  it("production: script-src không có unsafe-eval, không có nonce", () => {
    const csp = buildCsp(prod);
    expect(directive(csp, "script-src")).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp).not.toContain("nonce-");
    expect(csp).not.toContain("*");
  });

  it("development / test: thêm unsafe-eval và ws: cho HMR", () => {
    for (const NODE_ENV of ["development", "test", undefined]) {
      const csp = buildCsp({ NODE_ENV });
      expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
      expect(directive(csp, "connect-src")).toContain("ws:");
    }
    expect(directive(buildCsp(prod), "connect-src")).not.toContain("ws:");
  });

  it("chặn object, base, form ngoài, bị nhúng", () => {
    const csp = buildCsp(prod);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
    expect(directive(csp, "form-action")).toEqual(["'self'"]);
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
  });

  it("ảnh: cho data:, blob: (xem trước ảnh tải lên) và Cloudinary", () => {
    expect(directive(buildCsp(prod), "img-src")).toEqual([
      "'self'",
      "data:",
      "blob:",
      "https://res.cloudinary.com",
    ]);
  });

  it("connect-src: chỉ 'self' khi không có Sentry; thêm đúng origin của DSN khi có", () => {
    expect(directive(buildCsp(prod), "connect-src")).toEqual(["'self'"]);
    const csp = buildCsp({
      ...prod,
      NEXT_PUBLIC_SENTRY_DSN: "https://key@o123.ingest.sentry.io/456",
    });
    expect(directive(csp, "connect-src")).toEqual(["'self'", "https://o123.ingest.sentry.io"]);
  });

  it("DSN sai không mở thêm nguồn", () => {
    expect(sentryOrigin("không phải url")).toBeNull();
    expect(sentryOrigin("ftp://x@y/1")).toBeNull();
    expect(sentryOrigin("")).toBeNull();
    expect(sentryOrigin(undefined)).toBeNull();
  });

  it("upgrade-insecure-requests chỉ khi production và SITE_URL là https", () => {
    expect(buildCsp(prod)).toContain("upgrade-insecure-requests");
    expect(buildCsp({ NODE_ENV: "production", SITE_URL: "http://localhost:3000" })).not.toContain(
      "upgrade-insecure-requests",
    );
    expect(buildCsp({ NODE_ENV: "development", SITE_URL: "https://x.vn" })).not.toContain(
      "upgrade-insecure-requests",
    );
  });
});

describe("securityHeaders: CSP", () => {
  it("áp cho mọi đường dẫn bằng header Content-Security-Policy (không Report-Only)", () => {
    const rule = securityHeaders("production", prod).find((r) => r.source === "/:path*");
    expect(rule?.headers).toEqual([{ key: "Content-Security-Policy", value: buildCsp(prod) }]);
  });
});
