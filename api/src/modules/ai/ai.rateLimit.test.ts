import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { aiGuestKey, aiUserKey } from "./ai.rateLimit";

// M-1: khoá vãng lai gom IPv6 theo /48 (như lưới giờ trống), một dải /48 không nhân hạn mức.
const reqOf = (ip: string): Request => ({ ip, headers: {} }) as unknown as Request;

describe("aiGuestKey (IPv6 /48)", () => {
  it("hai địa chỉ IPv6 cùng /48 (khác nhau ở bit 49–64) → cùng một khoá", () => {
    expect(aiGuestKey(reqOf("2001:db8:1:100::1"))).toBe(aiGuestKey(reqOf("2001:db8:1:ff00::9")));
  });

  it("hai dải /48 khác nhau → hai khoá khác nhau", () => {
    expect(aiGuestKey(reqOf("2001:db8:1::1"))).not.toBe(aiGuestKey(reqOf("2001:db8:2::1")));
  });

  it("IPv4 giữ nguyên theo từng địa chỉ", () => {
    expect(aiGuestKey(reqOf("203.0.113.5"))).not.toBe(aiGuestKey(reqOf("203.0.113.6")));
  });

  it("aiUserKey của vãng lai dùng khoá /48 mặc định", () => {
    expect(aiUserKey(reqOf("2001:db8:1:100::1"))).toBe(aiUserKey(reqOf("2001:db8:1:ff00::9")));
  });
});
