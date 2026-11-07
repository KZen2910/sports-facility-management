import type { Response } from "express";
import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import type * as TokenModule from "./auth.token";
import {
  ACCESS_TOKEN_COOKIE,
  accessCookieOptions,
  clearAuthCookie,
  setAuthCookie,
  signAccessToken,
} from "./auth.token";

const SEVEN_DAYS_S = 7 * 24 * 60 * 60;

describe("signAccessToken (TC-112)", () => {
  it("ký HS256, sub là id dạng chuỗi, có role, hạn đúng 7 ngày", () => {
    const token = signAccessToken({ id: 12, role: Role.STAFF });
    const decoded = jwt.decode(token, { complete: true });
    expect(decoded?.header.alg).toBe("HS256");

    const payload = jwt.verify(token, process.env["JWT_SECRET"] ?? "", {
      algorithms: ["HS256"],
    });
    if (typeof payload === "string") throw new Error("payload phải là object");
    expect(payload.sub).toBe("12");
    expect(payload["role"]).toBe("STAFF");
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(SEVEN_DAYS_S);
  });
});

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
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const mod = await vi.importActual<typeof TokenModule>("./auth.token");
    expect(mod.accessCookieOptions).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      maxAge: SEVEN_DAYS_S * 1000,
    });
  });
});
