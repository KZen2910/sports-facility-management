import { describe, expect, it, vi } from "vitest";

// forgot-password-otp TC-1090: trang quên mật khẩu không có trong sitemap.

vi.mock("@/features/browse/server", () => ({
  getSitemapVenues: vi.fn().mockResolvedValue([]),
}));

describe("sitemap.ts", () => {
  it("không liệt kê /forgot-password", async () => {
    const { default: sitemap } = await import("../sitemap");
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls.some((url) => url.includes("forgot-password"))).toBe(false);
  });
});
