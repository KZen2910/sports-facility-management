import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { venueSchema } from "@/lib/validation/venues";
import {
  isGalleryFull,
  selectCover,
  toggleGalleryImage,
  withImageFieldErrors,
} from "./image-picker";

// Quy tắc chọn ảnh cụm sân (ui-polish design-api): ≤ 4 ảnh, không trùng, không chứa ảnh bìa.

const empty = { coverImage: null, gallery: [] as string[] };

describe("selectCover", () => {
  it("chọn ảnh bìa, giữ bộ ảnh", () => {
    expect(selectCover({ ...empty, gallery: ["football-2"] }, "football-1")).toEqual({
      coverImage: "football-1",
      gallery: ["football-2"],
    });
  });

  it("ảnh vừa chọn làm bìa bị bỏ khỏi bộ ảnh", () => {
    expect(
      selectCover({ coverImage: null, gallery: ["football-2", "football-3"] }, "football-2"),
    ).toEqual({ coverImage: "football-2", gallery: ["football-3"] });
  });

  it("null = không dùng ảnh bìa", () => {
    expect(selectCover({ coverImage: "football-1", gallery: ["a"] }, null)).toEqual({
      coverImage: null,
      gallery: ["a"],
    });
  });
});

describe("toggleGalleryImage", () => {
  it("thêm theo thứ tự chọn, bấm lại thì bỏ", () => {
    const one = toggleGalleryImage(empty, "football-2");
    const two = toggleGalleryImage(one, "badminton-1");
    expect(two.gallery).toEqual(["football-2", "badminton-1"]);
    expect(toggleGalleryImage(two, "football-2").gallery).toEqual(["badminton-1"]);
  });

  it("không thêm ảnh bìa", () => {
    const state = { coverImage: "football-1", gallery: [] };
    expect(toggleGalleryImage(state, "football-1")).toBe(state);
  });

  it("đủ 4 ảnh: không thêm ảnh thứ 5, vẫn bỏ được ảnh đã chọn", () => {
    const full = {
      coverImage: null,
      gallery: ["football-1", "football-2", "football-3", "football-4"],
    };
    expect(isGalleryFull(full.gallery)).toBe(true);
    expect(toggleGalleryImage(full, "football-5")).toBe(full);
    expect(toggleGalleryImage(full, "football-1").gallery).toHaveLength(3);
  });
});

describe("withImageFieldErrors", () => {
  it("gallery.<i> → gallery, ô khác giữ nguyên", () => {
    const error = new ApiError(400, "BAD_REQUEST", "x", [
      { field: "gallery.1", message: "Ảnh không có trong thư viện ảnh" },
      { field: "coverImage", message: "Ảnh bìa không có trong thư viện ảnh" },
    ]);
    const mapped = withImageFieldErrors(error) as ApiError;
    expect(mapped.details).toEqual([
      { field: "gallery", message: "Ảnh không có trong thư viện ảnh" },
      { field: "coverImage", message: "Ảnh bìa không có trong thư viện ảnh" },
    ]);
    expect(mapped.code).toBe("BAD_REQUEST");
  });

  it("lỗi không phải ApiError hoặc details không phải mảng → giữ nguyên", () => {
    const plain = new Error("x");
    expect(withImageFieldErrors(plain)).toBe(plain);
    const conflict = new ApiError(409, "HOURS_CONFLICT_BOOKINGS", "x", { count: 2 });
    expect(withImageFieldErrors(conflict)).toBe(conflict);
  });
});

describe("venueSchema – ảnh", () => {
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

  it("hợp lệ: bìa + 4 ảnh; bìa null + bộ ảnh rỗng", () => {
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
  });

  it("5 ảnh / trùng / chứa ảnh bìa / key lạ → lỗi tiếng Việt ở đúng ô", () => {
    expect(
      issues({ gallery: ["football-1", "football-2", "football-3", "football-4", "football-5"] }),
    ).toEqual([["gallery", "Bộ ảnh tối đa 4 ảnh"]]);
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
});
