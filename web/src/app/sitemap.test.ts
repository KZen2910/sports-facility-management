import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// TC-119 (phần sitemap.ts): giả getSitemapVenues.

const getSitemapVenues = vi.hoisted(() => vi.fn());
vi.mock("@/features/browse/server", () => ({ getSitemapVenues }));

import sitemap from "./sitemap";

beforeEach(() => {
  getSitemapVenues.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sitemap.ts", () => {
  it("/, /venues và từng cụm với lastModified = updatedAt, URL tuyệt đối mặc định localhost:3000", async () => {
    vi.stubEnv("SITE_URL", "");
    getSitemapVenues.mockResolvedValue([
      { slug: "clb-pickleball-sao-mai", updatedAt: "2026-11-09T03:00:00.000Z" },
      { slug: "nha-thi-dau-binh-minh", updatedAt: "2026-11-10T03:00:00.000Z" },
    ]);
    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toEqual([
      "http://localhost:3000/",
      "http://localhost:3000/venues",
      "http://localhost:3000/chinh-sach-bao-mat",
      "http://localhost:3000/dieu-khoan-su-dung",
      "http://localhost:3000/chinh-sach-huy-don",
      "http://localhost:3000/venues/clb-pickleball-sao-mai",
      "http://localhost:3000/venues/nha-thi-dau-binh-minh",
    ]);
    expect(entries[5].lastModified).toEqual(new Date("2026-11-09T03:00:00.000Z"));
  });

  it("SITE_URL có / cuối → không bị //", async () => {
    vi.stubEnv("SITE_URL", "https://datsan.vn/");
    getSitemapVenues.mockResolvedValue([{ slug: "san-a", updatedAt: "2026-11-09T03:00:00.000Z" }]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://datsan.vn/venues/san-a");
    expect(urls.every((u) => !u.slice(8).includes("//"))).toBe(true);
  });

  it("API lỗi → ném lỗi, không trả sitemap thiếu", async () => {
    getSitemapVenues.mockRejectedValue(new Error("API down"));
    await expect(sitemap()).rejects.toThrow();
  });
});
