// Lớp lưu trữ ảnh (media-upload design 3.3, ADR-0028). Phần còn lại của API chỉ biết interface này;
// Cloudinary nằm sau cloudinaryStorage.ts, test dùng fakeStorage.ts. Không có chế độ lưu ra đĩa.

export interface ImageStorage {
  readonly provider: "cloudinary" | "fake";
  /** URL gốc (không transform) mà file sẽ có, để INSERT dòng media_assets trước khi upload. */
  originalUrl(key: string): string;
  upload(key: string, data: Buffer, opts: { timeoutMs: number }): Promise<void>;
  delete(key: string): Promise<"deleted" | "not_found">;
}

// Lỗi của dịch vụ lưu ảnh. KHÔNG mang message gốc của SDK (có thể chứa chữ ký / khoá): chỉ mã HTTP
// và tên lỗi để log.
export class StorageError extends Error {
  constructor(
    public readonly kind: "UPLOAD" | "DELETE" | "TIMEOUT",
    public readonly httpCode?: number,
    public readonly causeName?: string,
  ) {
    super(`storage ${kind}`);
    this.name = "StorageError";
  }
}
