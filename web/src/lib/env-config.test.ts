import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { assertSiteUrl, parseDevOrigins, resolveApiUrl } from "./env-config";

// Khoá sinh ngẫu nhiên mỗi lần chạy, không ghi cứng chuỗi giống secret.
const key = randomBytes(32).toString("hex");

describe("resolveApiUrl (TH-B)", () => {
  it("mặc định http://localhost:5000 khi không đặt API_URL", () => {
    expect(resolveApiUrl({})).toBe("http://localhost:5000");
  });

  it("bỏ dấu / ở cuối", () => {
    expect(resolveApiUrl({ API_URL: "https://api.example.com//" })).toBe("https://api.example.com");
  });

  it("dev / CI không có khoá: http:// vẫn hợp lệ", () => {
    expect(resolveApiUrl({ NODE_ENV: "production", API_URL: "http://localhost:5000" })).toBe(
      "http://localhost:5000",
    );
    expect(resolveApiUrl({ NODE_ENV: "production", API_URL: "http://example.com" })).toBe(
      "http://example.com",
    );
    expect(
      resolveApiUrl({
        NODE_ENV: "development",
        API_URL: "http://example.com",
        INTERNAL_API_KEY: key,
      }),
    ).toBe("http://example.com");
  });

  it("production có khoá: chấp nhận https://", () => {
    expect(
      resolveApiUrl({
        NODE_ENV: "production",
        API_URL: "https://example.com",
        INTERNAL_API_KEY: key,
      }),
    ).toBe("https://example.com");
  });

  it("production có khoá: http:// tới localhost / 127.0.0.1 vẫn được (CI chạy build, start trên máy)", () => {
    for (const API_URL of ["http://localhost:5000", "http://127.0.0.1:5000"]) {
      expect(resolveApiUrl({ NODE_ENV: "production", API_URL, INTERNAL_API_KEY: key })).toBe(
        API_URL,
      );
    }
  });

  it("production có khoá: http:// tới máy khác thì ném lỗi, không in khoá", () => {
    const run = () =>
      resolveApiUrl({
        NODE_ENV: "production",
        API_URL: "http://example.com",
        INTERNAL_API_KEY: key,
      });
    expect(run).toThrow(/API_URL phải dùng https:\/\//);
    try {
      run();
    } catch (error) {
      expect((error as Error).message).not.toContain(key);
    }
  });

  it("không chấp nhận http://localhost.example.com giả localhost", () => {
    expect(() =>
      resolveApiUrl({
        NODE_ENV: "production",
        API_URL: "http://localhost.example.com",
        INTERNAL_API_KEY: key,
      }),
    ).toThrow();
  });

  it("API_URL không phải URL hoặc sai scheme thì ném lỗi", () => {
    expect(() => resolveApiUrl({ API_URL: "localhost:5000" })).toThrow();
    expect(() => resolveApiUrl({ API_URL: "khong-phai-url" })).toThrow(/không phải URL hợp lệ/);
    expect(() => resolveApiUrl({ API_URL: "ftp://example.com" })).toThrow(
      /http:\/\/ hoặc https:\/\//,
    );
  });
});

describe("parseDevOrigins", () => {
  it("không đặt biến thì rỗng", () => {
    expect(parseDevOrigins(undefined)).toEqual([]);
    expect(parseDevOrigins("")).toEqual([]);
  });

  it("tách dấu phẩy, bỏ khoảng trắng và mục rỗng", () => {
    expect(parseDevOrigins(" 192.168.1.166 , ,my-laptop.local,*.tunnel.example.com")).toEqual([
      "192.168.1.166",
      "my-laptop.local",
      "*.tunnel.example.com",
    ]);
  });

  it("chỉ giữ hostname khi ghi kèm scheme, cổng hoặc đường dẫn", () => {
    expect(parseDevOrigins("http://192.168.1.166:3000/login,192.168.1.20:3000")).toEqual([
      "192.168.1.166",
      "192.168.1.20",
    ]);
  });
});

describe("parseDevOrigins: wildcard quá rộng và IPv6", () => {
  it("bỏ *, **, *.*, *.com và cảnh báo đúng một lần", () => {
    const warn = vi.fn();
    expect(
      parseDevOrigins(
        "*, **,192.168.1.166,*.*,**.com,*.tunnel.example.com,**.dev.example.com",
        warn,
      ),
    ).toEqual(["192.168.1.166", "*.tunnel.example.com", "**.dev.example.com"]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("*, **, *.*, **.com");
  });

  it("không cảnh báo khi mọi mục đều hợp lệ", () => {
    const warn = vi.fn();
    expect(parseDevOrigins("192.168.1.166,*.example.com", warn)).toEqual([
      "192.168.1.166",
      "*.example.com",
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("giữ IPv6 trong ngoặc vuông, bỏ cổng và scheme", () => {
    const warn = vi.fn();
    expect(parseDevOrigins("[::1],http://[fe80::1]:3000/login,[FD00::2]", warn)).toEqual([
      "[::1]",
      "[fe80::1]",
      "[fd00::2]",
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("bỏ mục IPv6 hỏng (thiếu ngoặc đóng hoặc rỗng)", () => {
    expect(parseDevOrigins("[::1,[],192.168.1.20", vi.fn())).toEqual(["192.168.1.20"]);
  });
});

describe("assertSiteUrl (bảo mật T-1)", () => {
  it("không phải production → không kiểm (site.ts mặc định localhost:3000)", () => {
    expect(assertSiteUrl({})).toBeUndefined();
    expect(assertSiteUrl({ NODE_ENV: "development", SITE_URL: "rác" })).toBeUndefined();
    expect(assertSiteUrl({ NODE_ENV: "test" })).toBeUndefined();
  });

  it("production hợp lệ → trả origin, bỏ / cuối", () => {
    expect(assertSiteUrl({ NODE_ENV: "production", SITE_URL: "https://datsan.example.com/" })).toBe(
      "https://datsan.example.com",
    );
    expect(assertSiteUrl({ NODE_ENV: "production", SITE_URL: " http://localhost:4500 " })).toBe(
      "http://localhost:4500",
    );
  });

  it("production thiếu SITE_URL → lỗi có tên biến", () => {
    expect(() => assertSiteUrl({ NODE_ENV: "production" })).toThrow(/Thiếu SITE_URL/);
    expect(() => assertSiteUrl({ NODE_ENV: "production", SITE_URL: "  " })).toThrow(
      /Thiếu SITE_URL/,
    );
  });

  it("production sai định dạng → lỗi", () => {
    for (const SITE_URL of [
      "datsan.example.com",
      "ftp://datsan.example.com",
      "javascript:alert(1)",
      "https://datsan.example.com/app",
      "https://datsan.example.com?x=1",
      "https://user:pw@datsan.example.com",
    ]) {
      expect(() => assertSiteUrl({ NODE_ENV: "production", SITE_URL }), SITE_URL).toThrow(
        /SITE_URL/,
      );
    }
  });
});
