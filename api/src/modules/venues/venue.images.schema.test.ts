import { describe, expect, it } from "vitest";
import { createVenueSchema, updateVenueSchema } from "./venue.schema";
import { VENUE_IMAGE_MESSAGES as MSG } from "../../lib/venueImages";

// media-upload TC-731, TC-732, TC-737 (phần Zod): ảnh gửi lên là key thư viện hoặc { mediaId, alt? }
const base = {
  name: "Cụm thử",
  slug: "cum-thu",
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
};
const parse = (extra: Record<string, unknown>) =>
  updateVenueSchema.safeParse({ ...base, ...extra });
const messages = (extra: Record<string, unknown>) => {
  const r = parse(extra);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("TC-731: mediaId sai", () => {
  it.each([[0], [-1], [1.5], ["12"], [null], [undefined], [Number.NaN]])(
    "mediaId %j → %s",
    (mediaId) => {
      expect(messages({ coverImage: { mediaId } })).not.toEqual([]);
      expect(messages({ gallery: [{ mediaId }] })).not.toEqual([]);
    },
  );

  it("chuỗi 'm:12' không được nhận làm key; key không tồn tại bị từ chối", () => {
    expect(messages({ coverImage: "m:12" })).toEqual([MSG.coverInvalid]);
    expect(messages({ gallery: ["m:12"] })).toEqual([MSG.galleryItemInvalid]);
    expect(messages({ gallery: ["football-99"] })).toEqual([MSG.galleryItemInvalid]);
  });

  it("mediaId hợp lệ → nhận, thứ tự giữ nguyên, trộn với key mẫu", () => {
    const r = parse({
      coverImage: { mediaId: 3 },
      gallery: ["football-2", { mediaId: 4, alt: "x" }, "pickleball-1"],
    });
    expect(r.success).toBe(true);
    expect(r.data?.gallery).toEqual(["football-2", { mediaId: 4, alt: "x" }, "pickleball-1"]);
  });
});

describe("TC-732: không nhận URL", () => {
  it.each([
    [{ coverImage: { mediaId: 1, url: "https://evil.example/x.jpg" } }],
    [{ gallery: [{ url: "https://evil.example/x.jpg" }] }],
    [{ gallery: [{ mediaId: 1, url: "https://evil.example/x.jpg" }] }],
    [{ coverImage: "https://res.cloudinary.com/x/y.webp" }],
  ])("%j → 400", (extra) => {
    expect(messages(extra)).not.toEqual([]);
  });
});

describe("TC-733: giới hạn, trùng, chứa bìa", () => {
  it("5 ảnh bộ ảnh → câu tooMany", () => {
    expect(
      messages({ gallery: ["football-1", "football-2", "football-3", "football-4", "football-5"] }),
    ).toEqual([MSG.tooMany]);
    expect(MSG.tooMany).toBe(
      "Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước",
    );
  });

  it("trùng cùng mediaId hoặc cùng key → câu trùng", () => {
    expect(messages({ gallery: [{ mediaId: 1 }, { mediaId: 1, alt: "b" }] })).toEqual([
      MSG.galleryDuplicate,
    ]);
    expect(messages({ gallery: ["football-1", "football-1"] })).toEqual([MSG.galleryDuplicate]);
  });

  it("gallery chứa ảnh bìa (so theo danh tính, cả ảnh tải lên)", () => {
    expect(messages({ coverImage: { mediaId: 7 }, gallery: [{ mediaId: 7 }] })).toEqual([
      MSG.galleryHasCover,
    ]);
    expect(messages({ coverImage: "football-1", gallery: ["football-1"] })).toEqual([
      MSG.galleryHasCover,
    ]);
    expect(
      messages({ coverImage: { mediaId: 7 }, gallery: [{ mediaId: 8 }, "football-1"] }),
    ).toEqual([]);
  });
});

describe("TC-737: alt", () => {
  const altOf = (alt: unknown) => {
    const r = parse({ coverImage: { mediaId: 1, alt } });
    return r.success ? { ok: true as const, data: r.data.coverImage } : { ok: false as const };
  };

  it("150 ký tự nhận; 151 ký tự → câu altLength", () => {
    expect(altOf("a".repeat(150)).ok).toBe(true);
    expect(messages({ coverImage: { mediaId: 1, alt: "a".repeat(151) } })).toEqual([MSG.altLength]);
    expect(MSG.altLength).toBe("Mô tả ảnh tối đa 150 ký tự");
  });

  it("NFD → NFC; null / rỗng / khoảng trắng → null; thiếu alt → không có khoá alt", () => {
    expect(altOf("é")).toEqual({ ok: true, data: { mediaId: 1, alt: "é" } });
    expect(altOf(null)).toEqual({ ok: true, data: { mediaId: 1, alt: null } });
    expect(altOf("")).toEqual({ ok: true, data: { mediaId: 1, alt: null } });
    expect(altOf("   ")).toEqual({ ok: true, data: { mediaId: 1, alt: null } });
    const r = parse({ coverImage: { mediaId: 1 } });
    expect(r.success && r.data.coverImage).toEqual({ mediaId: 1 });
  });

  it("alt sai kiểu → câu altLength", () => {
    expect(messages({ coverImage: { mediaId: 1, alt: 5 } })).toEqual([MSG.altLength]);
  });

  it("createVenueSchema dùng cùng quy tắc", () => {
    const r = createVenueSchema.safeParse({ ...base, coverImage: { mediaId: 2 } });
    expect(r.success).toBe(true);
  });
});
