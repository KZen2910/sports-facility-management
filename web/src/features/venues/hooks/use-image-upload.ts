"use client";

import { useEffect, useRef } from "react";
import { INVALID_RESPONSE, NETWORK_ERROR, isErrorBody } from "@/lib/api";

// Hàng đợi tải ảnh cụm sân (media-upload design 4.2): gửi NỐI TIẾP từng file bằng XMLHttpRequest (fetch
// không có tiến độ tải lên; gửi song song bị API từ chối 429 MEDIA_UPLOAD_IN_PROGRESS), có tiến độ, thử
// lại và huỷ. Lớp ImageUploadQueue không phụ thuộc React để test với XHR giả; hook chỉ nối vòng đời
// component (huỷ hết khi rời form, không gọi callback sau khi đã rời).

export const UPLOAD_ENDPOINT = "/api/admin/media/venue-photos";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ACCEPTED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
/** Quá hạn này coi như lỗi mạng (API tự cắt ở 30 giây nhận body + 20 giây lưu ảnh). */
const REQUEST_TIMEOUT_MS = 120_000;

export type UploadedMedia = {
  mediaId: number;
  url: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
};

export type UploadCallbacks<T> = {
  /** 0–100; chỉ tới 99 cho tới khi máy chủ trả kết quả. */
  onProgress: (uid: string, percent: number) => void;
  onDone: (uid: string, media: T) => void;
  /** `code` là error.code của API, hoặc NETWORK_ERROR khi mất mạng / quá hạn. */
  onError: (uid: string, code: string) => void;
};

/**
 * Kiểm nhanh ở client để báo ngay, KHÔNG thay máy chủ (máy chủ kiểm theo nội dung): file quá 5 MB hoặc
 * đuôi / MIME rõ ràng không phải JPG, PNG, WebP. File đúng đuôi và MIME luôn được gửi.
 */
export function precheckImageFile(file: Pick<File, "name" | "type" | "size">): string | null {
  const name = file.name.toLowerCase();
  const extensionOk = ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
  const typeOk = file.type === "" || ACCEPTED_TYPES.includes(file.type);
  if (!extensionOk || !typeOk) return "MEDIA_UNSUPPORTED_TYPE";
  if (file.size > MAX_UPLOAD_BYTES) return "MEDIA_FILE_TOO_LARGE";
  return null;
}

/**
 * Tuỳ chọn theo loại ảnh. `parse` bắt buộc để kiểu kết quả `T` luôn được kiểm lúc chạy (không ép kiểu).
 * Ảnh cụm sân dùng `VENUE_PHOTO_UPLOAD`; ảnh hồ sơ (account-tabs 4.2) dùng endpoint
 * `/api/me/media/{avatar|cover}`, mã thành công 200 và `parse` nhận PublicUser.
 */
export type UploadOptions<T> = {
  endpoint?: string;
  /** Mã HTTP coi là thành công (cụm sân: 201; ảnh hồ sơ: 200). */
  successStatus?: number;
  /** Đọc `data` của response; trả null nếu sai dạng (→ INVALID_RESPONSE). */
  parse: (data: unknown) => T | null;
};

const isUploadedMedia = (value: unknown): value is UploadedMedia =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as UploadedMedia).mediaId === "number" &&
  typeof (value as UploadedMedia).url === "string";

/** Ảnh cụm sân: endpoint và mã 201 mặc định, `data` phải đúng dạng UploadedMedia. */
export const VENUE_PHOTO_UPLOAD: UploadOptions<UploadedMedia> = {
  parse: (data) => (isUploadedMedia(data) ? data : null),
};

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export type XhrFactory = () => XMLHttpRequest;

export class ImageUploadQueue<T> {
  private readonly files = new Map<string, File>();
  private readonly waiting: string[] = [];
  private active: { uid: string; xhr: XMLHttpRequest } | null = null;
  private disposed = false;

  constructor(
    private readonly callbacks: () => UploadCallbacks<T>,
    private readonly createXhr: XhrFactory = () => new XMLHttpRequest(),
    private readonly options: UploadOptions<T>,
  ) {}

  /** Đưa file vào hàng đợi (gửi lần lượt). File không qua kiểm nhanh báo lỗi ngay, không gửi. */
  enqueue(entries: readonly { uid: string; file: File }[]): void {
    for (const { uid, file } of entries) {
      this.files.set(uid, file);
      const code = precheckImageFile(file);
      if (code) this.callbacks().onError(uid, code);
      else this.waiting.push(uid);
    }
    this.pump();
  }

  /** "Thử lại": đưa file đã lỗi vào hàng đợi lại (nơi gọi tự đặt ô về trạng thái đang tải). */
  retry(uid: string): void {
    if (!this.files.has(uid) || this.waiting.includes(uid) || this.active?.uid === uid) return;
    this.waiting.push(uid);
    this.pump();
  }

  /** Huỷ một ảnh: bỏ khỏi hàng đợi, ngắt request nếu đang chạy, quên file. */
  cancel(uid: string): void {
    this.files.delete(uid);
    const at = this.waiting.indexOf(uid);
    if (at >= 0) this.waiting.splice(at, 1);
    if (this.active?.uid === uid) {
      const { xhr } = this.active;
      this.active = null;
      xhr.abort();
      this.pump();
    }
  }

  /** Rời form: ngắt request đang chạy, bỏ mọi file chờ, không gọi callback nữa. */
  dispose(): void {
    this.disposed = true;
    this.waiting.length = 0;
    this.files.clear();
    const current = this.active;
    this.active = null;
    current?.xhr.abort();
  }

  private pump(): void {
    if (this.disposed || this.active) return;
    const uid = this.waiting.shift();
    if (uid === undefined) return;
    const file = this.files.get(uid);
    if (!file) return this.pump();
    this.send(uid, file);
  }

  private finish(uid: string): boolean {
    if (this.disposed || this.active?.uid !== uid) return false;
    this.active = null;
    return true;
  }

  private send(uid: string, file: File): void {
    const xhr = this.createXhr();
    this.active = { uid, xhr };
    xhr.open("POST", this.options.endpoint ?? UPLOAD_ENDPOINT);
    xhr.withCredentials = true;
    xhr.timeout = REQUEST_TIMEOUT_MS;
    xhr.setRequestHeader("Accept", "application/json");

    xhr.upload.onprogress = (event) => {
      if (this.disposed || this.active?.uid !== uid || !event.lengthComputable) return;
      this.callbacks().onProgress(
        uid,
        Math.min(99, Math.round((event.loaded / event.total) * 100)),
      );
    };
    xhr.onload = () => {
      if (!this.finish(uid)) return;
      const body = parseBody(xhr.responseText);
      if (
        xhr.status === (this.options.successStatus ?? 201) &&
        typeof body === "object" &&
        body !== null &&
        "data" in body
      ) {
        const { data } = body as { data: unknown };
        const parsed = this.options.parse(data);
        if (parsed !== null) {
          this.files.delete(uid);
          this.callbacks().onDone(uid, parsed);
        } else this.callbacks().onError(uid, INVALID_RESPONSE);
      } else {
        this.callbacks().onError(uid, isErrorBody(body) ? body.error.code : INVALID_RESPONSE);
      }
      this.pump();
    };
    const networkFailure = () => {
      if (!this.finish(uid)) return;
      this.callbacks().onError(uid, NETWORK_ERROR);
      this.pump();
    };
    xhr.onerror = networkFailure;
    xhr.ontimeout = networkFailure;

    const form = new FormData();
    form.append("file", file, file.name);
    xhr.send(form);
  }
}

/** Hàng đợi tải ảnh gắn với vòng đời component: rời form là huỷ hết. Callback luôn là bản mới nhất. */
export function useImageUpload<T>(
  callbacks: UploadCallbacks<T>,
  createXhr: XhrFactory | undefined,
  options: UploadOptions<T>,
) {
  const latest = useRef(callbacks);
  useEffect(() => {
    latest.current = callbacks;
  });
  const queue = useRef<ImageUploadQueue<T> | null>(null);
  // Tuỳ chọn là hằng số theo loại ảnh: đọc lúc tạo hàng đợi, đổi giữa chừng không tạo lại hàng đợi
  const optionsRef = useRef(options);

  // Chỉ tạo lại hàng đợi khi `createXhr` đổi; nơi gọi phải truyền tham chiếu ổn định (hằng số hoặc
  // useCallback), nếu không mỗi lần render sẽ huỷ hàng đợi và các request đang chạy.
  useEffect(() => {
    const created = new ImageUploadQueue<T>(() => latest.current, createXhr, optionsRef.current);
    queue.current = created;
    return () => {
      created.dispose();
      queue.current = null;
    };
  }, [createXhr]);

  return {
    enqueue: (entries: readonly { uid: string; file: File }[]) => queue.current?.enqueue(entries),
    retry: (uid: string) => queue.current?.retry(uid),
    cancel: (uid: string) => queue.current?.cancel(uid),
  };
}
