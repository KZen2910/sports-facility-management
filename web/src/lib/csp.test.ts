import { describe, expect, it } from "vitest";
import { buildCsp, sentryOrigin } from "./csp";
import { PAGE_SOURCE, securityHeaders } from "./security-headers";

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
    for (const NODE_ENV of ["development", "test"]) {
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

  it("NODE_ENV thiếu hoặc lạ: mặc định chặt (không unsafe-eval, không ws:)", () => {
    for (const NODE_ENV of [undefined, "", "staging", "Production"]) {
      const csp = buildCsp({ NODE_ENV });
      expect(csp).not.toContain("unsafe-eval");
      expect(csp).not.toContain("ws:");
    }
  });

  it("không mở worker blob, media blob, font data (không dùng)", () => {
    const csp = buildCsp(prod);
    expect(directive(csp, "worker-src")).toEqual(["'self'"]);
    expect(directive(csp, "font-src")).toEqual(["'self'"]);
    expect(directive(csp, "media-src")).toBeNull();
  });

  it.each([
    "https://key@*.sentry.io/1",
    "https://key@a.io;script-src%20*/1",
    "https://key@a'b.io/1",
    "https://key@a.io%20b.io/1",
  ])("DSN có ký tự lạ trong host bị bỏ: %s", (dsn) => {
    expect(sentryOrigin(dsn)).toBeNull();
    expect(directive(buildCsp({ ...prod, NEXT_PUBLIC_SENTRY_DSN: dsn }), "connect-src")).toEqual([
      "'self'",
    ]);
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

describe("securityHeaders: CSP và header chung", () => {
  const rules = securityHeaders("production", prod);
  const page = rules.find((r) => r.source === PAGE_SOURCE);
  const value = (key: string) => page?.headers.find((h) => h.key === key)?.value;

  it("trang: CSP thật (không Report-Only), nosniff, Referrer-Policy", () => {
    expect(value("Content-Security-Policy")).toBe(buildCsp(prod));
    expect(page?.headers.some((h) => /report-only/i.test(h.key))).toBe(false);
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(page?.headers.some((h) => h.key === "Permissions-Policy")).toBe(false);
  });

  it("source khớp / và các trang, không khớp /api", () => {
    const re = new RegExp(`^${PAGE_SOURCE.replace(/^\//, "/")}$`);
    for (const ok of ["/", "/venues", "/venues/abc", "/admin/bookings", "/apiary", "/api-docs"]) {
      expect(re.test(ok), ok).toBe(true);
    }
    for (const no of ["/api", "/api/", "/api/auth/login"]) expect(re.test(no), no).toBe(false);
  });

  it("rule /admin đứng sau rule trang: Referrer-Policy same-origin thắng", () => {
    const pageIdx = rules.findIndex((r) => r.source === PAGE_SOURCE);
    const adminIdx = rules.findIndex((r) => r.source === "/admin/:path*");
    expect(adminIdx).toBeGreaterThan(pageIdx);
    expect(rules[adminIdx]?.headers).toContainEqual({
      key: "Referrer-Policy",
      value: "same-origin",
    });
  });
});
