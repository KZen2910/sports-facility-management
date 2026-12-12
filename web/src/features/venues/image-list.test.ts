import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  COVER_DROPPED_MESSAGE,
  EMPTY_IMAGE_LIST,
  IMAGE_LIMIT_MESSAGE,
  MAX_IMAGES,
  addFiles,
  addLibrary,
  countImages,
  fromImages,
  hasPending,
  move,
  orderedItems,
  patchUpload,
  remove,
  reorder,
  setCover,
  toPayload,
  withImageFieldErrors,
  type ImageItem,
  type ImageListState,
  type UploadItem,
} from "./image-list";

let counter = 0;
const uid = () => `u${++counter}`;
const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const lib = (key: string, id = key): ImageItem => ({ uid: id, source: "library", key });
const up = (id: string, patch: Partial<UploadItem> = {}): UploadItem => ({
  uid: id,
  source: "upload",
  status: "done",
  progress: 100,
  fileName: `${id}.jpg`,
  mediaId: Number(id.replace(/\D/g, "")) || 1,
  url: "https://res.cloudinary.com/c/image/upload/x.webp",
  alt: "",
  ...patch,
});
const uids = (state: ImageListState) => orderedItems(state).map((i) => i.uid);
const state = (cover: ImageItem | null, gallery: ImageItem[]): ImageListState => ({
  cover,
  gallery,
});
const FULL = state(lib("football-1", "c"), [
  lib("football-2", "g1"),
  lib("football-3", "g2"),
  lib("football-4", "g3"),
  lib("football-5", "g4"),
]);

describe("addFiles (TC-776, TC-777)", () => {
  const opts = { makeUid: uid, makePreview: (f: File) => `blob:${f.name}` };

  it("(a) còn 5 chỗ, 3 file → nhận cả 3, thêm cuối bộ ảnh, có xem trước", () => {
    const r = addFiles(EMPTY_IMAGE_LIST, [file("a"), file("b"), file("c")], opts);
    expect(r.accepted).toHaveLength(3);
    expect(r.rejected).toEqual([]);
    expect(r.message).toBeNull();
    expect(r.state.cover).toBeNull();
    expect(r.state.gallery.map((i) => i.uid)).toEqual(r.accepted.map((a) => a.uid));
    expect(r.state.gallery[0]).toMatchObject({
      source: "upload",
      status: "uploading",
      progress: 0,
      previewUrl: "blob:a",
      fileName: "a",
    });
  });

  it("(b) đủ 1 bìa + 4 ảnh, 2 file → không nhận file nào, báo giới hạn", () => {
    const r = addFiles(FULL, [file("a"), file("b")], opts);
    expect(r.accepted).toEqual([]);
    expect(r.state).toBe(FULL);
    expect(r.message).toBe(IMAGE_LIMIT_MESSAGE);
    expect(r.message).toBe("Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước");
  });

  it("(c) còn 1 chỗ, 3 file → nhận file đầu, 2 file sau vào rejected kèm thông báo", () => {
    const four = state(lib("football-1", "c"), FULL.gallery.slice(0, 3));
    const r = addFiles(four, [file("a"), file("b"), file("c")], opts);
    expect(r.accepted.map((a) => a.file.name)).toEqual(["a"]);
    expect(r.rejected.map((f) => f.name)).toEqual(["b", "c"]);
    expect(r.message).toContain("2 ảnh không được thêm");
    expect(countImages(r.state)).toBe(MAX_IMAGES);
  });

  it("bộ ảnh đủ 4, chưa có bìa → file mới thành ảnh bìa (TQ-3); đã có bìa → không nhận", () => {
    const noCover = state(null, FULL.gallery);
    const r = addFiles(noCover, [file("a"), file("b")], opts);
    expect(r.state.cover).toMatchObject({ source: "upload", fileName: "a" });
    expect(r.state.gallery).toHaveLength(4);
    expect(r.accepted).toHaveLength(1);
    expect(r.rejected).toHaveLength(1);
    expect(addFiles(FULL, [file("a")], opts).accepted).toEqual([]);
  });

  it("không có file → không đổi, không thông báo", () => {
    const r = addFiles(EMPTY_IMAGE_LIST, [], opts);
    expect(r.state).toEqual(EMPTY_IMAGE_LIST);
    expect(r.message).toBeNull();
  });
});

describe("addLibrary (TC-778)", () => {
  it("không thêm ảnh mẫu đã có (kể cả đang là ảnh bìa)", () => {
    const s = state(lib("football-1", "c"), [lib("football-2", "g")]);
    expect(addLibrary(s, "football-1", uid).state).toBe(s);
    expect(addLibrary(s, "football-2", uid)).toEqual({ state: s, message: null });
  });

  it("danh sách đủ → không thêm, báo giới hạn", () => {
    const r = addLibrary(FULL, "badminton-1", uid);
    expect(r.state).toBe(FULL);
    expect(r.message).toBe(IMAGE_LIMIT_MESSAGE);
  });

  it("chung giới hạn với ảnh tải lên", () => {
    const s = state(up("m1"), [up("m2"), up("m3"), up("m4"), lib("football-1", "g")]);
    expect(addLibrary(s, "football-2", uid).message).toBe(IMAGE_LIMIT_MESSAGE);
    const room = state(up("m1"), [up("m2")]);
    const r = addLibrary(room, "pickleball-1", uid);
    expect(r.state.gallery.at(-1)).toMatchObject({ source: "library", key: "pickleball-1" });
  });
});

describe("setCover (TC-779)", () => {
  it("(a) chưa có bìa: ảnh thành bìa, rời bộ ảnh", () => {
    const s = state(null, [lib("football-1", "a"), lib("football-2", "b")]);
    const r = setCover(s, "b");
    expect(r.state.cover?.uid).toBe("b");
    expect(r.state.gallery.map((i) => i.uid)).toEqual(["a"]);
    expect(r.message).toBeNull();
  });

  it("(b) có bìa, bộ ảnh còn chỗ: bìa cũ về ĐẦU bộ ảnh", () => {
    const s = state(lib("football-1", "c"), [lib("football-2", "a"), lib("football-3", "b")]);
    const r = setCover(s, "b");
    expect(r.state.cover?.uid).toBe("b");
    expect(r.state.gallery.map((i) => i.uid)).toEqual(["c", "a"]);
  });

  it("chọn ảnh đang ở đủ 4: vẫn đủ chỗ cho bìa cũ (bộ ảnh 4 → 3 → 4)", () => {
    const r = setCover(FULL, "g3");
    expect(r.state.cover?.uid).toBe("g3");
    expect(r.state.gallery.map((i) => i.uid)).toEqual(["c", "g1", "g2", "g4"]);
    expect(r.dropped).toBeNull();
  });

  it("(c) bộ ảnh vẫn đủ 4 sau khi lấy ảnh ra (dữ liệu quá hạn mức): bìa cũ bị gỡ + cảnh báo", () => {
    const over = state(lib("football-1", "c"), [...FULL.gallery, lib("badminton-1", "g5")]);
    const r = setCover(over, "g5");
    expect(r.state.cover?.uid).toBe("g5");
    expect(r.state.gallery).toHaveLength(4);
    expect(r.state.gallery.some((i) => i.uid === "c")).toBe(false);
    expect(r.dropped?.uid).toBe("c");
    expect(r.message).toBe(COVER_DROPPED_MESSAGE);
    expect(r.message).toBe("Ảnh bìa cũ đã được gỡ vì bộ ảnh đã đủ 4 ảnh");
  });

  it("uid không có trong bộ ảnh (đã là bìa / không tồn tại) → không đổi", () => {
    expect(setCover(FULL, "c").state).toBe(FULL);
    expect(setCover(FULL, "zzz").state).toBe(FULL);
  });
});

describe("move / reorder / remove (TC-780)", () => {
  const s = state(lib("football-1", "c"), [
    lib("football-2", "a"),
    lib("football-3", "b"),
    lib("football-4", "d"),
  ]);

  it("move ở biên không đổi, ở giữa đổi chỗ; ảnh bìa không di chuyển", () => {
    expect(move(s, "a", -1)).toBe(s);
    expect(move(s, "d", 1)).toBe(s);
    expect(uids(move(s, "b", -1))).toEqual(["c", "b", "a", "d"]);
    expect(uids(move(s, "b", 1))).toEqual(["c", "a", "d", "b"]);
    expect(move(s, "c", 1)).toBe(s);
    expect(move(s, "zzz", 1)).toBe(s);
  });

  it("reorder đúng thứ tự; chỉ số sai / giống nhau → không đổi", () => {
    expect(uids(reorder(s, 2, 0))).toEqual(["c", "d", "a", "b"]);
    expect(uids(reorder(s, 0, 2))).toEqual(["c", "b", "d", "a"]);
    expect(reorder(s, 1, 1)).toBe(s);
    expect(reorder(s, -1, 1)).toBe(s);
    expect(reorder(s, 0, 9)).toBe(s);
    expect(reorder(s, 0.5, 1)).toBe(s);
  });

  it("remove ảnh thường; gỡ bìa KHÔNG đôn ảnh khác lên; trả ảnh bị gỡ (để huỷ request)", () => {
    const r1 = remove(s, "b");
    expect(uids(r1.state)).toEqual(["c", "a", "d"]);
    expect(r1.removed?.uid).toBe("b");
    const r2 = remove(s, "c");
    expect(r2.state.cover).toBeNull();
    expect(r2.state.gallery.map((i) => i.uid)).toEqual(["a", "b", "d"]);
    const loading = state(null, [up("m1", { status: "uploading", progress: 40 })]);
    expect(remove(loading, "m1").removed).toMatchObject({ status: "uploading" });
    expect(remove(s, "zzz")).toEqual({ state: s, removed: null });
  });
});

describe("hasPending / toPayload (TC-781)", () => {
  const mixed = state(lib("football-1", "c"), [
    up("m1", { alt: "  Cổng chính  " }),
    up("m2", { status: "uploading", progress: 30, mediaId: undefined, url: undefined }),
    up("m3", { status: "error", errorCode: "MEDIA_UNSUPPORTED_TYPE", mediaId: undefined }),
    lib("football-2", "g"),
    up("m5", { alt: "   " }),
  ]);

  it("hasPending chỉ true khi còn ảnh uploading", () => {
    expect(hasPending(mixed)).toBe(true);
    expect(hasPending(remove(mixed, "m2").state)).toBe(false);
    expect(hasPending(EMPTY_IMAGE_LIST)).toBe(false);
  });

  it("toPayload chỉ ảnh done + ảnh mẫu, bỏ ảnh lỗi / đang tải, giữ thứ tự, alt trống → null", () => {
    expect(toPayload(mixed)).toEqual({
      coverImage: "football-1",
      gallery: [{ mediaId: 1, alt: "Cổng chính" }, "football-2", { mediaId: 5, alt: null }],
    });
  });

  it("bìa là ảnh chưa xong → coverImage null; không ảnh → rỗng", () => {
    expect(toPayload(state(up("m9", { status: "uploading" }), [])).coverImage).toBeNull();
    expect(toPayload(EMPTY_IMAGE_LIST)).toEqual({ coverImage: null, gallery: [] });
  });
});

describe("fromImages / patchUpload", () => {
  it("dựng từ response: key → ảnh mẫu, object → ảnh tải lên đã xong, alt null → trống", () => {
    const s = fromImages(
      {
        coverImage: { mediaId: 4, url: "https://x/y", width: 1600, height: 1000, alt: null },
        gallery: ["football-2", { mediaId: 5, url: "https://x/z", width: 1, height: 1, alt: "A" }],
      },
      uid,
    );
    expect(s.cover).toMatchObject({ source: "upload", status: "done", mediaId: 4, alt: "" });
    expect(s.gallery[0]).toMatchObject({ source: "library", key: "football-2" });
    expect(s.gallery[1]).toMatchObject({ mediaId: 5, alt: "A", url: "https://x/z" });
  });

  it("patchUpload chỉ sửa đúng ảnh tải lên có uid đó", () => {
    const s = state(up("m1"), [lib("football-1", "a"), up("m2", { status: "uploading" })]);
    const next = patchUpload(s, "m2", { progress: 60 });
    expect((next.gallery[1] as UploadItem).progress).toBe(60);
    expect(next.cover).toBe(s.cover);
    expect(patchUpload(s, "a", { progress: 1 }).gallery[0]).toBe(s.gallery[0]);
  });
});

describe("withImageFieldErrors", () => {
  it("gallery, gallery.<i>, coverImage.<...> → gộp về ô gallery / coverImage; ô khác giữ nguyên", () => {
    const error = new ApiError(400, "BAD_REQUEST", "x", [
      { field: "gallery.1", message: "m1" },
      { field: "gallery", message: "m2" },
      { field: "gallery.2.mediaId", message: "m3" },
      { field: "coverImage.mediaId", message: "m4" },
      { field: "coverImage", message: "m5" },
      { field: "name", message: "m6" },
    ]);
    const mapped = withImageFieldErrors(error) as ApiError;
    expect(mapped.details).toEqual([
      { field: "gallery", message: "m1" },
      { field: "gallery", message: "m2" },
      { field: "gallery", message: "m3" },
      { field: "coverImage", message: "m4" },
      { field: "coverImage", message: "m5" },
      { field: "name", message: "m6" },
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
