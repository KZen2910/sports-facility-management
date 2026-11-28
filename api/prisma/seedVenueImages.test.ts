import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { coverImageSchema, galleryExcludesCover, gallerySchema } from "../src/lib/venueImages";
import { SEED_VENUE_IMAGES, seedVenueImagesFor } from "./seedVenueImages";

// Seed gán ảnh cho MỌI cụm mẫu (ui-polish design-api.md): ảnh bìa + 3 ảnh bộ ảnh hợp lệ.

// Slug cụm mẫu đọc thẳng từ seed.ts (mảng `venues` khai báo `slug: "..."` ở đầu dòng 6 dấu cách)
const seedSlugs = () => {
  const source = readFileSync(path.resolve(__dirname, "seed.ts"), "utf8");
  return [...source.matchAll(/^ {6}slug: "([a-z0-9-]+)",$/gm)].map((m) => m[1]!);
};

describe("ảnh cụm sân mẫu", () => {
  it("mọi cụm trong seed.ts đều có ảnh, không thừa slug", () => {
    const slugs = seedSlugs();
    expect(slugs.length).toBeGreaterThanOrEqual(6);
    expect(Object.keys(SEED_VENUE_IMAGES).sort()).toEqual([...slugs].sort());
    for (const slug of slugs) expect(() => seedVenueImagesFor(slug)).not.toThrow();
  });

  it.each(Object.entries(SEED_VENUE_IMAGES))(
    "%s: bìa + 3 ảnh, key thuộc thư viện, bộ ảnh không chứa bìa",
    (_slug, images) => {
      expect(coverImageSchema.parse(images.coverImage)).not.toBeNull();
      expect(gallerySchema.parse(images.gallery)).toHaveLength(3);
      expect(galleryExcludesCover(images.coverImage, images.gallery)).toBe(true);
    },
  );

  it("ảnh bìa khác nhau giữa các cụm, dùng đủ 3 môn", () => {
    const covers = Object.values(SEED_VENUE_IMAGES).map((v) => v.coverImage);
    expect(new Set(covers).size).toBe(covers.length);
    const sports = new Set(covers.map((c) => c?.split("-")[0]));
    expect(sports).toEqual(new Set(["football", "pickleball", "badminton"]));
  });

  it("ảnh bìa theo môn chính của cụm", () => {
    expect(seedVenueImagesFor("clb-pickleball-sao-mai").coverImage).toMatch(/^pickleball-/);
    expect(seedVenueImagesFor("san-bong-hoang-hon").coverImage).toMatch(/^football-/);
    expect(seedVenueImagesFor("san-cau-long-dem-xanh").coverImage).toMatch(/^badminton-/);
  });

  it("slug chưa khai báo ảnh → dừng seed", () => {
    expect(() => seedVenueImagesFor("cum-moi")).toThrow(/chưa có ảnh/);
  });

  it("trả bản sao: sửa kết quả không đổi dữ liệu gốc", () => {
    seedVenueImagesFor("clb-pickleball-sao-mai").gallery.push("football-1");
    expect(SEED_VENUE_IMAGES["clb-pickleball-sao-mai"]?.gallery).toHaveLength(3);
  });
});
