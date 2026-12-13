import { describe, expect, it } from "vitest";
import robots from "../robots";
import { metadata } from "./page";

// forgot-password-otp TC-1090 (AC-05.1, Q12): noindex, không chặn trong robots.ts, không vào sitemap.

describe("/forgot-password – SEO", () => {
  it("title 'Quên mật khẩu', robots index: false, follow: false", () => {
    expect(metadata.title).toBe("Quên mật khẩu");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("không chặn trong robots.ts (không phải khu vực riêng tư)", () => {
    const rules = robots().rules;
    const disallow = Array.isArray(rules) ? rules[0]?.disallow : rules?.disallow;
    expect(disallow).not.toContain("/forgot-password");
  });
});
