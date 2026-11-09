import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseDevOrigins, resolveApiUrl } from "./env-config";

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
