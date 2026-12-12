import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

// TC-720: bản Cloudinary test bằng mock SDK, KHÔNG có cuộc gọi mạng nào.
const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  uploadStream: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("cloudinary", () => ({
  v2: {
    config: mocks.config,
    uploader: { upload_stream: mocks.uploadStream, destroy: mocks.destroy },
  },
}));

import { createCloudinaryStorage } from "./cloudinaryStorage";
import { StorageError } from "./imageStorage";

let storage: ReturnType<typeof createCloudinaryStorage>;

// Dựng upload_stream giả: gọi callback theo kịch bản khi stream.end()
const fakeUpload = (outcome: "ok" | { http_code: number } | "silent") => {
  mocks.uploadStream.mockImplementation(
    (_opts: unknown, cb: (err?: unknown, res?: unknown) => void) => {
      const stream = new PassThrough();
      stream.on("finish", () => {
        if (outcome === "ok") cb(undefined, { public_id: "x" });
        else if (outcome !== "silent") {
          cb(Object.assign(new Error("secret=abc123 signature leaked"), outcome));
        }
      });
      stream.resume();
      return stream;
    },
  );
};

beforeEach(() => {
  mocks.config.mockReset();
  storage = createCloudinaryStorage({ cloudName: "demo", apiKey: "k", apiSecret: "s" });
  mocks.uploadStream.mockReset();
  mocks.destroy.mockReset();
});

describe("createCloudinaryStorage", () => {
  it("cấu hình SDK bằng khoá, dựng URL gốc không transform", () => {
    expect(mocks.config).toHaveBeenCalledWith(
      expect.objectContaining({ cloud_name: "demo", secure: true }),
    );
    expect(storage.provider).toBe("cloudinary");
    expect(storage.originalUrl("sfm/prod/venue-photo/u1")).toBe(
      "https://res.cloudinary.com/demo/image/upload/sfm/prod/venue-photo/u1.webp",
    );
  });

  it("upload gọi upload_stream với public_id = key, overwrite false, resource_type image", async () => {
    fakeUpload("ok");
    await storage.upload("sfm/test/venue-photo/u1", Buffer.from("x"), { timeoutMs: 1000 });
    expect(mocks.uploadStream).toHaveBeenCalledWith(
      expect.objectContaining({
        public_id: "sfm/test/venue-photo/u1",
        overwrite: false,
        resource_type: "image",
        type: "upload",
      }),
      expect.any(Function),
    );
  });

  it("upload lỗi SDK → StorageError chỉ có http_code, KHÔNG mang message của SDK", async () => {
    fakeUpload({ http_code: 401 });
    const err = await storage
      .upload("k", Buffer.from("x"), { timeoutMs: 1000 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StorageError);
    expect((err as StorageError).httpCode).toBe(401);
    expect(JSON.stringify(err)).not.toContain("secret");
    expect((err as StorageError).message).not.toContain("secret");
  });

  it("upload quá timeoutMs → StorageError TIMEOUT", async () => {
    fakeUpload("silent");
    const err = await storage
      .upload("k", Buffer.from("x"), { timeoutMs: 20 })
      .catch((e: unknown) => e);
    expect((err as StorageError).kind).toBe("TIMEOUT");
  });

  it("delete: ok → deleted, not found → not_found, lỗi → StorageError", async () => {
    mocks.destroy.mockResolvedValueOnce({ result: "ok" });
    expect(await storage.delete("k")).toBe("deleted");
    expect(mocks.destroy).toHaveBeenCalledWith("k", expect.objectContaining({ invalidate: true }));
    mocks.destroy.mockResolvedValueOnce({ result: "not found" });
    expect(await storage.delete("k")).toBe("not_found");
    mocks.destroy.mockRejectedValueOnce(
      Object.assign(new Error("boom secret"), { http_code: 500 }),
    );
    const err = await storage.delete("k").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StorageError);
    expect((err as StorageError).httpCode).toBe(500);
  });
});
