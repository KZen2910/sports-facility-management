import { randomBytes } from "node:crypto";
import type { Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import type * as AuthCookieModule from "./authCookie";
import {
  ACCESS_TOKEN_COOKIE,
  accessCookieOptions,
  clearAuthCookie,
  setAuthCookie,
} from "./authCookie";

const SEVEN_DAYS_S = 7 * 24 * 60 * 60;

describe("cookie phiên (BR-07)", () => {
  // Response giả chỉ cần cookie / clearCookie
  const fakeRes = () => {
    const res = { cookie: vi.fn(), clearCookie: vi.fn() };
    return { res, asResponse: res as unknown as Response };
  };

  it("accessCookieOptions khi NODE_ENV=test: httpOnly, lax, path /, 7 ngày, không secure", () => {
    expect(accessCookieOptions).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: SEVEN_DAYS_S * 1000,
    });
  });

  it("setAuthCookie đặt cookie access_token với accessCookieOptions", () => {
    const { res, asResponse } = fakeRes();
    setAuthCookie(asResponse, "tok");
    expect(res.cookie).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE, "tok", accessCookieOptions);
  });

  it("clearAuthCookie xoá cookie với cùng path / sameSite / httpOnly, không có maxAge", () => {
    const { res, asResponse } = fakeRes();
    clearAuthCookie(asResponse);
    expect(res.clearCookie).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE, {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
    });
  });
});

describe("accessCookieOptions khi NODE_ENV=production (TC-111)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("bật secure", async () => {
    // Production đòi secret không phải chuỗi mẫu và TRUST_PROXY khai báo rõ (envSchema)
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    vi.stubEnv("TRUST_PROXY", "1");
    vi.stubEnv("INTERNAL_API_KEY", randomBytes(32).toString("hex"));
    vi.stubEnv("CHECKIN_QR_SECRET", randomBytes(32).toString("hex"));
    vi.stubEnv("PASSWORD_RESET_SECRET", randomBytes(32).toString("hex"));
    vi.resetModules();
    const mod = await vi.importActual<typeof AuthCookieModule>("./authCookie");
    expect(mod.accessCookieOptions).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      maxAge: SEVEN_DAYS_S * 1000,
    });
  });
});
