// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR } from "@/lib/api";
import { FakeXhr } from "@/test/fake-xhr";
import {
  ImageUploadQueue,
  UPLOAD_ENDPOINT,
  precheckImageFile,
  VENUE_PHOTO_UPLOAD,
  useImageUpload,
  type UploadCallbacks,
  type UploadedMedia,
} from "./use-image-upload";

// TC-782..TC-786 (media-upload): hàng đợi tải ảnh với XHR giả.

const factory = () => FakeXhr.factory();
const media = (id: number) => ({
  data: {
    mediaId: id,
    url: `https://res.cloudinary.com/c/image/upload/${id}.webp`,
    width: 1600,
    height: 1000,
    bytes: 9,
    format: "webp",
  },
});
const error = (code: string) => ({ error: { code, message: "technical" } });
const jpg = (name: string, size = 10) => {
  const file = new File(["x"], name, { type: "image/jpeg" });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const callbacks = () => ({
  onProgress: vi.fn<UploadCallbacks<UploadedMedia>["onProgress"]>(),
  onDone: vi.fn<UploadCallbacks<UploadedMedia>["onDone"]>(),
  onError: vi.fn<UploadCallbacks<UploadedMedia>["onError"]>(),
});

describe("ImageUploadQueue", () => {
  it("TC-782: gửi NỐI TIẾP, có tiến độ, field `file`, withCredentials, xong báo mediaId + url", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([
      { uid: "a", file: jpg("a.jpg") },
      { uid: "b", file: jpg("b.jpg") },
      { uid: "c", file: jpg("c.jpg") },
    ]);
    expect(FakeXhr.all).toHaveLength(1); // file 2 chỉ bắt đầu sau khi file 1 xong
    const first = FakeXhr.all[0];
    expect(first.method).toBe("POST");
    expect(first.url).toBe(UPLOAD_ENDPOINT);
    expect(first.withCredentials).toBe(true);
    expect((first.body?.get("file") as File).name).toBe("a.jpg");
    first.progress(50, 100);
    expect(cb.onProgress).toHaveBeenCalledWith("a", 50);
    first.progress(100, 100);
    expect(cb.onProgress).toHaveBeenLastCalledWith("a", 99);
    first.respond(201, media(11));
    expect(cb.onDone).toHaveBeenCalledWith("a", expect.objectContaining({ mediaId: 11 }));
    expect(FakeXhr.all).toHaveLength(2);
    FakeXhr.all[1].respond(201, media(12));
    FakeXhr.all[2].respond(201, media(13));
    expect(cb.onDone).toHaveBeenCalledTimes(3);
  });

  it("TC-783: mỗi mã lỗi báo đúng error.code; file khác vẫn tải tiếp", () => {
    const codes = [
      [415, "MEDIA_UNSUPPORTED_TYPE"],
      [413, "MEDIA_FILE_TOO_LARGE"],
      [422, "MEDIA_DIMENSIONS_TOO_LARGE"],
      [422, "MEDIA_DIMENSIONS_TOO_SMALL"],
      [429, "TOO_MANY_REQUESTS"],
      [503, "MEDIA_DISABLED"],
      [502, "MEDIA_STORAGE_FAILED"],
      [408, "MEDIA_UPLOAD_TIMEOUT"],
      [403, "DEMO_ACCOUNT_READONLY"],
    ] as const;
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([
      ...codes.map((_, i) => ({ uid: `f${i}`, file: jpg(`${i}.jpg`) })),
      { uid: "ok", file: jpg("ok.jpg") },
    ]);
    codes.forEach(([status, code], i) => {
      FakeXhr.all[i].respond(status, error(code));
      expect(cb.onError).toHaveBeenNthCalledWith(i + 1, `f${i}`, code);
    });
    FakeXhr.all[codes.length].respond(201, media(99));
    expect(cb.onDone).toHaveBeenCalledWith("ok", expect.objectContaining({ mediaId: 99 }));
  });

  it("phản hồi không đúng dạng → INVALID_RESPONSE (không lộ nội dung)", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([{ uid: "a", file: jpg("a.jpg") }]);
    FakeXhr.all[0].status = 502;
    FakeXhr.all[0].responseText = "<html>Bad gateway</html>";
    FakeXhr.all[0].onload?.();
    expect(cb.onError).toHaveBeenCalledWith("a", "INVALID_RESPONSE");
  });

  it("TC-784: onerror / ontimeout → NETWORK_ERROR; Thử lại đưa file vào hàng đợi, lần này thành công", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([
      { uid: "a", file: jpg("a.jpg") },
      { uid: "b", file: jpg("b.jpg") },
    ]);
    FakeXhr.all[0].onerror?.();
    expect(cb.onError).toHaveBeenCalledWith("a", NETWORK_ERROR);
    FakeXhr.all[1].ontimeout?.();
    expect(cb.onError).toHaveBeenCalledWith("b", NETWORK_ERROR);

    queue.retry("a");
    expect(FakeXhr.all).toHaveLength(3);
    expect((FakeXhr.all[2].body?.get("file") as File).name).toBe("a.jpg");
    FakeXhr.all[2].respond(201, media(5));
    expect(cb.onDone).toHaveBeenCalledWith("a", expect.objectContaining({ mediaId: 5 }));
    // ảnh đã xong không retry được nữa; uid lạ bị bỏ qua
    queue.retry("a");
    queue.retry("zzz");
    expect(FakeXhr.all).toHaveLength(3);
  });

  it("cancel: ngắt request đang chạy và đi tiếp file kế; file chờ bị huỷ không bao giờ gửi", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([
      { uid: "a", file: jpg("a.jpg") },
      { uid: "b", file: jpg("b.jpg") },
      { uid: "c", file: jpg("c.jpg") },
    ]);
    queue.cancel("b");
    queue.cancel("a");
    expect(FakeXhr.all[0].aborted).toBe(true);
    expect(FakeXhr.all).toHaveLength(2); // sang c, bỏ b
    expect((FakeXhr.all[1].body?.get("file") as File).name).toBe("c.jpg");
    expect(cb.onError).not.toHaveBeenCalled();
  });

  it("TC-785: dispose huỷ request đang chạy, không gửi file chờ, không callback nữa", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([
      { uid: "a", file: jpg("a.jpg") },
      { uid: "b", file: jpg("b.jpg") },
    ]);
    queue.dispose();
    expect(FakeXhr.all[0].aborted).toBe(true);
    FakeXhr.all[0].respond(201, media(1));
    FakeXhr.all[0].progress(1, 2);
    expect(FakeXhr.all).toHaveLength(1);
    expect(cb.onDone).not.toHaveBeenCalled();
    expect(cb.onProgress).not.toHaveBeenCalled();
  });

  it("TC-786: file .gif / > 5 MB / MIME lạ báo ngay, không gửi XHR; .jpg đúng MIME luôn được gửi", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD);
    queue.enqueue([
      { uid: "gif", file: new File(["x"], "a.gif", { type: "image/gif" }) },
      { uid: "big", file: jpg("big.jpg", 5 * 1024 * 1024 + 1) },
      { uid: "pdf", file: new File(["x"], "a.jpg", { type: "application/pdf" }) },
      { uid: "ok", file: jpg("fake-but-named.jpg") },
    ]);
    expect(cb.onError).toHaveBeenCalledWith("gif", "MEDIA_UNSUPPORTED_TYPE");
    expect(cb.onError).toHaveBeenCalledWith("big", "MEDIA_FILE_TOO_LARGE");
    expect(cb.onError).toHaveBeenCalledWith("pdf", "MEDIA_UNSUPPORTED_TYPE");
    expect(FakeXhr.all).toHaveLength(1);
    expect((FakeXhr.all[0].body?.get("file") as File).name).toBe("fake-but-named.jpg");
  });
});

describe("precheckImageFile", () => {
  it("biên 5 MB và MIME rỗng", () => {
    expect(
      precheckImageFile({ name: "a.PNG", type: "image/png", size: 5 * 1024 * 1024 }),
    ).toBeNull();
    expect(precheckImageFile({ name: "a.webp", type: "", size: 1 })).toBeNull();
    expect(precheckImageFile({ name: "a.heic", type: "image/heic", size: 1 })).toBe(
      "MEDIA_UNSUPPORTED_TYPE",
    );
    expect(precheckImageFile({ name: "noext", type: "image/jpeg", size: 1 })).toBe(
      "MEDIA_UNSUPPORTED_TYPE",
    );
  });
});

describe("useImageUpload", () => {
  it("rời form (unmount) → huỷ request đang chạy, không gọi callback sau đó", () => {
    const cb = callbacks();
    const { result, unmount } = renderHook(() => useImageUpload(cb, factory(), VENUE_PHOTO_UPLOAD));
    result.current.enqueue([
      { uid: "a", file: jpg("a.jpg") },
      { uid: "b", file: jpg("b.jpg") },
    ]);
    expect(FakeXhr.all).toHaveLength(1);
    unmount();
    expect(FakeXhr.all[0].aborted).toBe(true);
    FakeXhr.all[0].respond(201, media(1));
    expect(cb.onDone).not.toHaveBeenCalled();
    expect(FakeXhr.all).toHaveLength(1);
  });
});

describe("ImageUploadQueue với tuỳ chọn ảnh hồ sơ (account-tabs 4.2)", () => {
  const user = { id: 1, name: "An", email: "a@x.vn", phone: null, role: "ADMIN" };
  const options = {
    endpoint: "/api/me/media/cover",
    successStatus: 200,
    parse: (data: unknown) =>
      typeof data === "object" && data !== null && "id" in data ? (data as typeof user) : null,
  };

  it("gửi tới endpoint riêng, 200 + PublicUser → onDone nhận người dùng", () => {
    const cb = { onProgress: vi.fn(), onDone: vi.fn(), onError: vi.fn() };
    const queue = new ImageUploadQueue<typeof user>(() => cb, factory(), options);
    queue.enqueue([{ uid: "a", file: jpg("a.jpg") }]);
    expect(FakeXhr.all[0].url).toBe("/api/me/media/cover");
    FakeXhr.all[0].respond(200, { data: user });
    expect(cb.onDone).toHaveBeenCalledWith("a", user);
    expect(cb.onError).not.toHaveBeenCalled();
  });

  it("201 không phải mã thành công của ảnh hồ sơ → lỗi INVALID_RESPONSE", () => {
    const cb = { onProgress: vi.fn(), onDone: vi.fn(), onError: vi.fn() };
    const queue = new ImageUploadQueue<typeof user>(() => cb, factory(), options);
    queue.enqueue([{ uid: "a", file: jpg("a.jpg") }]);
    FakeXhr.all[0].respond(201, { data: user });
    expect(cb.onDone).not.toHaveBeenCalled();
    expect(cb.onError).toHaveBeenCalledWith("a", "INVALID_RESPONSE");
  });

  it("body sai dạng → INVALID_RESPONSE; lỗi API → error.code", () => {
    const cb = { onProgress: vi.fn(), onDone: vi.fn(), onError: vi.fn() };
    const queue = new ImageUploadQueue<typeof user>(() => cb, factory(), options);
    queue.enqueue([
      { uid: "a", file: jpg("a.jpg") },
      { uid: "b", file: jpg("b.jpg") },
    ]);
    FakeXhr.all[0].respond(200, { data: { nope: 1 } });
    expect(cb.onError).toHaveBeenCalledWith("a", "INVALID_RESPONSE");
    FakeXhr.all[1].respond(403, error("FORBIDDEN"));
    expect(cb.onError).toHaveBeenCalledWith("b", "FORBIDDEN");
  });

  it("không truyền tuỳ chọn: vẫn là ảnh cụm sân (endpoint cũ, 201)", () => {
    const cb = callbacks();
    new ImageUploadQueue(() => cb, factory(), VENUE_PHOTO_UPLOAD).enqueue([
      { uid: "a", file: jpg("a.jpg") },
    ]);
    expect(FakeXhr.all[0].url).toBe(UPLOAD_ENDPOINT);
  });
});
