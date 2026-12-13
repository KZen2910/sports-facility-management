import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// TC-772, TC-773 (media-upload): kiểm tĩnh các trang công khai. Ảnh tải lên chỉ đổi NGUỒN ảnh; SEO giữ
// nguyên: Server Component, ISR 300 giây (ADR-0006), generateMetadata, JSON-LD, ảnh Open Graph tự vẽ.

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const pages = {
  "/": read("../../page.tsx"),
  "/venues": read("../(list)/page.tsx"),
  "/venues/[slug]": read("./page.tsx"),
};

describe("trang công khai vẫn là Server Component (TC-773)", () => {
  it.each(Object.entries(pages))("%s không có 'use client'", (_route, source) => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
  });

  it("trang chi tiết: revalidate = 300, generateMetadata và JSON-LD còn", () => {
    const page = pages["/venues/[slug]"];
    expect(page).toMatch(/export const revalidate = 300;/);
    expect(page).toContain("generateMetadata");
    expect(page).toContain("venueJsonLd");
    expect(page).toContain("JsonLd");
  });
});

describe("Open Graph giữ thẻ tự vẽ (TC-772, Q8)", () => {
  const og = read("./opengraph-image.tsx");

  it("không tham chiếu ảnh bìa, ảnh tải lên hay Cloudinary", () => {
    expect(og).toContain("renderOgCard");
    expect(og).not.toMatch(/coverImage|gallery|resolveVenueImage|cloudinary|mediaId/i);
  });

  it("metadata trang chi tiết không tự gắn ảnh bìa vào openGraph.images", () => {
    const page = pages["/venues/[slug]"];
    expect(page).not.toMatch(/images\s*:/);
    expect(page).not.toMatch(/coverImage/);
  });
});
