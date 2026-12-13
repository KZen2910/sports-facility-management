import { describe, expect, it } from "vitest";
import { DISPLAY_TRANSFORM } from "./mediaLimits";
import { mediaDisplayUrl } from "./mediaDisplayUrl";

// TC-721: transform cố định chèn sau /image/upload/
describe("mediaDisplayUrl", () => {
  const original =
    "https://res.cloudinary.com/demo-cloud_1/image/upload/sfm/prod/venue-photo/abc.webp";

  it("chèn đúng transform 16:10 sau /image/upload/", () => {
    expect(DISPLAY_TRANSFORM).toBe("c_fill,g_center,ar_16:10,w_1600,f_auto,q_auto");
    expect(mediaDisplayUrl(original)).toBe(
      `https://res.cloudinary.com/demo-cloud_1/image/upload/${DISPLAY_TRANSFORM}/sfm/prod/venue-photo/abc.webp`,
    );
  });

  it("chạy lại không chèn đôi", () => {
    const once = mediaDisplayUrl(original);
    expect(mediaDisplayUrl(once)).toBe(once);
  });

  it.each([
    "https://example.com/image/upload/a.webp",
    "http://res.cloudinary.com/x/image/upload/a.webp",
    "https://res.cloudinary.com.evil.com/x/image/upload/a.webp",
    "/venues/football-1.webp",
    "",
  ])("URL không phải Cloudinary giữ nguyên: %j", (url) => {
    expect(mediaDisplayUrl(url)).toBe(url);
  });
});
