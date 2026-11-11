import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_URL, absoluteUrl, resolveSiteUrl } from "./site";

// TC-119 (phần site.ts): SITE_URL mặc định, bỏ "/" cuối, URL tuyệt đối không có "//".

describe("resolveSiteUrl", () => {
  it("không đặt / rỗng → http://localhost:3000", () => {
    expect(resolveSiteUrl(undefined)).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl("")).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl("   ")).toBe(DEFAULT_SITE_URL);
  });

  it("bỏ dấu / cuối", () => {
    expect(resolveSiteUrl("https://datsan.vn/")).toBe("https://datsan.vn");
    expect(resolveSiteUrl("https://datsan.vn///")).toBe("https://datsan.vn");
  });

  it("giá trị không phải URL http(s) → mặc định", () => {
    expect(resolveSiteUrl("datsan.vn")).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl("ftp://datsan.vn")).toBe(DEFAULT_SITE_URL);
  });
});

describe("absoluteUrl", () => {
  it("ghép không bị //", () => {
    expect(absoluteUrl("/venues", "https://datsan.vn")).toBe("https://datsan.vn/venues");
    expect(absoluteUrl("venues/a", "https://datsan.vn")).toBe("https://datsan.vn/venues/a");
  });
});
