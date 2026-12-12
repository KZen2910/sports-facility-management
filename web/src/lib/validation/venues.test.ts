import { describe, expect, it } from "vitest";
import { VENUE_IMAGE_MESSAGES, venueSchema } from "./venues";

// TC-774 (media-upload): ảnh cụm sân trong schema form; cùng kết quả và câu lỗi với API (xem
// venues.parity.test.ts, chạy cùng bộ dữ liệu qua cả hai bên).

const venue = {
  name: "CLB Pickleball Sao Mai",
  slug: "clb-pickleball-sao-mai",
  address: "Số 2 Đường Mẫu, Quận 1",
  description: "",
  openTime: "06:00",
  closeTime: "23:00",
};

const issues = (patch: Record<string, unknown>) =>
  (venueSchema.safeParse({ ...venue, ...patch }).error?.issues ?? []).map((i) => [
    i.path.join("."),
    i.message,
  ]);

describe("venueSchema – ảnh", () => {
  it("hợp lệ: bìa + 4 ảnh; bìa null + bộ ảnh rỗng; trộn ảnh mẫu và ảnh tải lên", () => {
    expect(
      issues({
        coverImage: "pickleball-2",
        gallery: ["pickleball-1", "pickleball-3", "football-1", "badminton-1"],
      }),
    ).toEqual([]);
    expect(venueSchema.parse({ ...venue, coverImage: null, gallery: [] })).toMatchObject({
      coverImage: null,
      gallery: [],
    });
    const mixed = venueSchema.parse({
      ...venue,
      coverImage: { mediaId: 1, alt: "  Cổng chính " },
      gallery: ["football-1", { mediaId: 2, alt: "   " }, { mediaId: 3 }],
    });
    expect(mixed.coverImage).toEqual({ mediaId: 1, alt: "Cổng chính" });
    expect(mixed.gallery).toEqual(["football-1", { mediaId: 2, alt: null }, { mediaId: 3 }]);
  });

  it("5 ảnh / trùng / chứa ảnh bìa / key lạ → lỗi tiếng Việt ở đúng ô", () => {
    expect(
      issues({ gallery: ["football-1", "football-2", "football-3", "football-4", "football-5"] }),
    ).toEqual([["gallery", VENUE_IMAGE_MESSAGES.tooMany]]);
    expect(issues({ gallery: ["football-1", "football-1"] })).toEqual([
      ["gallery", "Bộ ảnh có ảnh bị trùng"],
    ]);
    expect(issues({ coverImage: "football-1", gallery: ["football-1"] })).toEqual([
      ["gallery", "Bộ ảnh không được chứa ảnh bìa"],
    ]);
    expect(issues({ coverImage: "football-9" })).toEqual([
      ["coverImage", "Ảnh bìa không có trong thư viện ảnh"],
    ]);
  });

  it("ảnh tải lên: trùng mediaId, bìa nằm trong bộ ảnh, > 4 ảnh trộn", () => {
    expect(issues({ gallery: [{ mediaId: 1 }, { mediaId: 1, alt: "x" }] })).toEqual([
      ["gallery", "Bộ ảnh có ảnh bị trùng"],
    ]);
    expect(issues({ coverImage: { mediaId: 1 }, gallery: [{ mediaId: 1 }] })).toEqual([
      ["gallery", "Bộ ảnh không được chứa ảnh bìa"],
    ]);
    expect(
      issues({
        gallery: [{ mediaId: 1 }, { mediaId: 2 }, { mediaId: 3 }, "football-1", "football-2"],
      }),
    ).toEqual([["gallery", VENUE_IMAGE_MESSAGES.tooMany]]);
  });

  it("alt: tối đa 150 ký tự theo NFC; 151 → altLength; object có url / mediaId sai → mediaInvalid", () => {
    expect(issues({ coverImage: { mediaId: 1, alt: "a".repeat(150) } })).toEqual([]);
    // 150 ký tự dạng NFD (ệ = 2–3 điểm mã) vẫn đủ sau khi chuẩn hoá NFC
    expect(issues({ coverImage: { mediaId: 1, alt: "ệ".normalize("NFD").repeat(150) } })).toEqual(
      [],
    );
    expect(issues({ coverImage: { mediaId: 1, alt: "a".repeat(151) } })).toEqual([
      ["coverImage", VENUE_IMAGE_MESSAGES.altLength],
    ]);
    expect(issues({ coverImage: { mediaId: 1, url: "https://evil.example/x.jpg" } })).toEqual([
      ["coverImage", VENUE_IMAGE_MESSAGES.mediaInvalid],
    ]);
    expect(issues({ gallery: [{ mediaId: 0 }] })).toEqual([
      ["gallery.0", VENUE_IMAGE_MESSAGES.mediaInvalid],
    ]);
  });
});
