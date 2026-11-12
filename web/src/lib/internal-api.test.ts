import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CLIENT_IP_HEADER,
  INTERNAL_KEY_HEADER,
  browserProxyHeaders,
  clientIpFrom,
  internalApiHeaders,
} from "./internal-api";

// CAO-1: header nội bộ server Next gửi cho API (api/src/middlewares/rateLimit.ts `clientKey`).

const key = randomBytes(32).toString("hex");

describe("clientIpFrom", () => {
  it("lấy phần tử đầu của x-forwarded-for (bỏ khoảng trắng)", () => {
    expect(clientIpFrom(new Headers({ "x-forwarded-for": " 203.0.113.7, 10.0.0.1" }))).toBe(
      "203.0.113.7",
    );
  });

  it("không có x-forwarded-for thì dùng x-real-ip", () => {
    expect(clientIpFrom(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIpFrom(new Headers({ "x-forwarded-for": " ", "x-real-ip": "::1" }))).toBe("::1");
  });

  it("không có cả hai → null", () => {
    expect(clientIpFrom(new Headers())).toBeNull();
  });
});

describe("internalApiHeaders", () => {
  it("không có khoá → không gửi header nào", () => {
    expect(internalApiHeaders(new Headers({ "x-forwarded-for": "203.0.113.7" }), "")).toEqual({});
    expect(internalApiHeaders(new Headers(), undefined)).toEqual({});
  });

  it("có khoá → gửi khoá và IP người dùng", () => {
    expect(internalApiHeaders(new Headers({ "x-forwarded-for": "203.0.113.7" }), key)).toEqual({
      [INTERNAL_KEY_HEADER]: key,
      [CLIENT_IP_HEADER]: "203.0.113.7",
    });
  });

  it("có khoá nhưng không biết IP → chỉ gửi khoá", () => {
    expect(internalApiHeaders(new Headers(), key)).toEqual({ [INTERNAL_KEY_HEADER]: key });
  });
});

describe("browserProxyHeaders (TH-1)", () => {
  it("có khoá và IP → khoá + IP", () => {
    expect(browserProxyHeaders(new Headers({ "x-real-ip": "198.51.100.4" }), key)).toEqual({
      [INTERNAL_KEY_HEADER]: key,
      [CLIENT_IP_HEADER]: "198.51.100.4",
    });
  });

  it("có khoá nhưng không biết IP → không gửi gì (không dùng hạn mức internal-render)", () => {
    expect(browserProxyHeaders(new Headers(), key)).toEqual({});
    expect(browserProxyHeaders(new Headers({ "x-forwarded-for": " , " }), key)).toEqual({});
  });

  it("không có khoá → không gửi gì", () => {
    expect(browserProxyHeaders(new Headers({ "x-forwarded-for": "203.0.113.7" }), "")).toEqual({});
  });
});
