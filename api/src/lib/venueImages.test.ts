import { describe, expect, it } from "vitest";
import {
  MAX_GALLERY_IMAGES,
  VENUE_IMAGE_KEYS,
  VENUE_IMAGE_MESSAGES as MSG,
  coverImageSchema,
  galleryExcludesCover,
  gallerySchema,
  isVenueImageKey,
  parseImageRef,
  parseVenueImageRefs,
  refToStored,
  readCoverImage,
  readGallery,
  toVenueImages,
} from "./venueImages";

// Thư viện ảnh cụm sân (ui-polish design-api.md): danh sách key cố định + Zod schema.

const messagesOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((i) => i.message) ?? [];

describe("VENUE_IMAGE_KEYS", () => {
  it("đúng 15 key, 5 ảnh mỗi môn, không trùng, vừa VARCHAR(40)", () => {
    expect(VENUE_IMAGE_KEYS).toHaveLength(15);
    expect(new Set(VENUE_IMAGE_KEYS).size).toBe(15);
    for (const sport of ["football", "pickleball", "badminton"]) {
      expect(VENUE_IMAGE_KEYS.filter((k) => k.startsWith(`${sport}-`))).toEqual(
        [1, 2, 3, 4, 5].map((i) => `${sport}-${i}`),
      );
    }
    for (const k of VENUE_IMAGE_KEYS) {
      expect(k.length).toBeLessThanOrEqual(40);
      // Key dùng thẳng làm tên file web/public/venues/<key>.webp
      expect(k).toMatch(/^[a-z]+-[1-5]$/);
    }
  });

  it("isVenueImageKey chỉ nhận key trong thư viện", () => {
    expect(isVenueImageKey("football-1")).toBe(true);
    for (const v of ["football-6", "Football-1", " football-1", "../etc/passwd", "", 1, null]) {
      expect(isVenueImageKey(v)).toBe(false);
    }
  });
});

describe("coverImageSchema", () => {
  it("nhận key hợp lệ và null", () => {
    expect(coverImageSchema.parse("badminton-3")).toBe("badminton-3");
    expect(coverImageSchema.parse(null)).toBeNull();
  });

  it.each(["tennis-1", "football-0", "https://evil.example/x.webp", 5, [], {}])(
    "%j → câu ảnh bìa không có trong thư viện",
    (value) => {
      expect(messagesOf(coverImageSchema.safeParse(value))).toEqual([MSG.coverInvalid]);
    },
  );
});

describe("gallerySchema", () => {
  it("nhận [] và tối đa 4 key không trùng", () => {
    expect(gallerySchema.parse([])).toEqual([]);
    const four = ["football-1", "football-2", "pickleball-1", "badminton-5"];
    expect(gallerySchema.parse(four)).toEqual(four);
  });

  it("5 ảnh → câu tối đa", () => {
    const five = VENUE_IMAGE_KEYS.slice(0, MAX_GALLERY_IMAGES + 1);
    expect(messagesOf(gallerySchema.safeParse(five))).toContain(MSG.tooMany);
  });

  it("trùng ảnh → câu trùng", () => {
    expect(messagesOf(gallerySchema.safeParse(["football-1", "football-1"]))).toEqual([
      MSG.galleryDuplicate,
    ]);
  });

  it("key lạ trong mảng → câu ảnh không có trong thư viện", () => {
    expect(messagesOf(gallerySchema.safeParse(["football-1", "golf-1"]))).toEqual([
      MSG.galleryItemInvalid,
    ]);
  });

  it.each(["football-1", null, { 0: "football-1" }, 3])("%j không phải mảng → 400", (value) => {
    expect(messagesOf(gallerySchema.safeParse(value))).toEqual([MSG.galleryInvalid]);
  });
});

describe("galleryExcludesCover", () => {
  it("bộ ảnh chứa ảnh bìa → false; không có bìa → true", () => {
    expect(galleryExcludesCover("football-1", ["football-1"])).toBe(false);
    expect(galleryExcludesCover("football-1", ["football-2"])).toBe(true);
    expect(galleryExcludesCover(null, ["football-1"])).toBe(true);
    expect(galleryExcludesCover(undefined, [])).toBe(true);
  });
});

describe("đọc cột ảnh từ DB", () => {
  it("readGallery: null / không phải mảng → []; bỏ key lạ, trùng; nhận chuỗi JSON", () => {
    expect(readGallery(null)).toEqual([]);
    expect(readGallery({ a: 1 })).toEqual([]);
    expect(readGallery("không phải JSON")).toEqual([]);
    expect(readGallery(["football-1", "x", 3, "football-1", "pickleball-2"])).toEqual([
      "football-1",
      "pickleball-2",
    ]);
    expect(readGallery('["badminton-1","badminton-2"]')).toEqual(["badminton-1", "badminton-2"]);
    expect(readGallery(VENUE_IMAGE_KEYS)).toHaveLength(MAX_GALLERY_IMAGES);
  });

  it("readCoverImage: key không còn trong thư viện → null", () => {
    expect(readCoverImage("football-2")).toBe("football-2");
    expect(readCoverImage("old-key")).toBeNull();
    expect(readCoverImage(null)).toBeNull();
  });

  it("toVenueImages: luôn có gallery là mảng, bỏ ảnh trùng ảnh bìa", () => {
    expect(toVenueImages({ coverImage: null, gallery: null })).toEqual({
      coverImage: null,
      gallery: [],
    });
    expect(
      toVenueImages({ coverImage: "football-1", gallery: ["football-1", "football-2"] }),
    ).toEqual({ coverImage: "football-1", gallery: ["football-2"] });
  });
});

describe("parseImageRef / parseVenueImageRefs (media-upload)", () => {
  it("nhận key thư viện và m:<id> đúng dạng, bỏ phần còn lại", () => {
    expect(parseImageRef("football-1")).toEqual({ kind: "library", key: "football-1" });
    expect(parseImageRef("m:12")).toEqual({ kind: "media", id: 12 });
    for (const bad of [
      "m:0",
      "m:-1",
      "m:abc",
      "m:01",
      "m:12 ",
      "m:99999999999",
      "M:1",
      "football-99",
      5,
      null,
    ]) {
      expect(parseImageRef(bad)).toBeNull();
    }
  });

  it("gộp, bỏ trùng, cắt 4 phần tử đầu rồi bỏ ảnh bìa khỏi bộ ảnh, giữ thứ tự", () => {
    const parsed = parseVenueImageRefs({
      coverImage: "m:5",
      gallery: ["football-1", "m:5", "m:6", "football-1", "x", "m:7", "football-2", "football-3"],
    });
    expect(parsed.cover).toEqual({ kind: "media", id: 5 });
    expect(parsed.gallery.map(refToStored)).toEqual(["football-1", "m:6", "m:7"]);
  });

  it("nhận chuỗi JSON, cột rỗng → rỗng", () => {
    expect(
      parseVenueImageRefs({ coverImage: null, gallery: '["m:1","football-2"]' }).gallery,
    ).toHaveLength(2);
    expect(parseVenueImageRefs({ coverImage: null, gallery: null })).toEqual({
      cover: null,
      gallery: [],
    });
  });
});

describe("mediaInvalid / tooMany / altLength", () => {
  it("câu thông báo đúng design 2.4", () => {
    expect(MSG.mediaInvalid).toBe("Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại");
    expect(MSG.tooMany).toBe(
      "Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước",
    );
    expect(MSG.altLength).toBe("Mô tả ảnh tối đa 150 ký tự");
  });
});
