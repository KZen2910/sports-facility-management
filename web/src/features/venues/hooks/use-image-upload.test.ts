// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR } from "@/lib/api";
import {
  ImageUploadQueue,
  UPLOAD_ENDPOINT,
  precheckImageFile,
  useImageUpload,
  type UploadCallbacks,
} from "./use-image-upload";

// TC-782..TC-786 (media-upload): hàng đợi tải ảnh với XHR giả.

class FakeXhr {
  static all: FakeXhr[] = [];
  method = "";
  url = "";
  withCredentials = false;
  timeout = 0;
  headers: Record<string, string> = {};
  status = 0;
  responseText = "";
  body: FormData | null = null;
  aborted = false;
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;

  constructor() {
    FakeXhr.all.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: FormData) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total } as ProgressEvent);
  }
  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
  }
}

const factory = () => {
  FakeXhr.all = [];
  return () => new FakeXhr() as unknown as XMLHttpRequest;
};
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
const callbacks = (): UploadCallbacks & {
  onProgress: ReturnType<typeof vi.fn>;
  onDone: ReturnType<typeof vi.fn>;
  onError: ReturnType<typeof vi.fn>;
} => ({ onProgress: vi.fn(), onDone: vi.fn(), onError: vi.fn() });

describe("ImageUploadQueue", () => {
  it("TC-782: gửi NỐI TIẾP, có tiến độ, field `file`, withCredentials, xong báo mediaId + url", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory());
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
    const queue = new ImageUploadQueue(() => cb, factory());
    queue.enqueue([
      ...codes.map(([, code], i) => ({ uid: `f${i}`, file: jpg(`${i}.jpg`) })),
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
    const queue = new ImageUploadQueue(() => cb, factory());
    queue.enqueue([{ uid: "a", file: jpg("a.jpg") }]);
    FakeXhr.all[0].status = 502;
    FakeXhr.all[0].responseText = "<html>Bad gateway</html>";
    FakeXhr.all[0].onload?.();
    expect(cb.onError).toHaveBeenCalledWith("a", "INVALID_RESPONSE");
  });

  it("TC-784: onerror / ontimeout → NETWORK_ERROR; Thử lại đưa file vào hàng đợi, lần này thành công", () => {
    const cb = callbacks();
    const queue = new ImageUploadQueue(() => cb, factory());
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
    const queue = new ImageUploadQueue(() => cb, factory());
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
    const queue = new ImageUploadQueue(() => cb, factory());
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
    const queue = new ImageUploadQueue(() => cb, factory());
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
    const { result, unmount } = renderHook(() => useImageUpload(cb, factory()));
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
