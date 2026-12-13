import { type ImageStorage, StorageError } from "./imageStorage";

// Bản giả cho test (NODE_ENV=test luôn dùng, giống email): lưu trong bộ nhớ, không gọi mạng.
export type FakeOp = "upload" | "delete";

export type FakeStorage = ImageStorage & {
  readonly files: Map<string, Buffer>;
  readonly uploadCalls: number;
  readonly deleteCalls: number;
  has(key: string): boolean;
  /** Lần gọi kế tiếp của `op` ném lỗi (một lần). */
  failNext(op: FakeOp): void;
  /** `count` lần upload kế tiếp chờ `ms` mili giây (dài hơn timeoutMs thì hết hạn → lỗi). */
  delayNextUpload(ms: number, count?: number): void;
  reset(): void;
};

export const FAKE_CLOUD_NAME = "fake-cloud";

export const createFakeStorage = (): FakeStorage => {
  const files = new Map<string, Buffer>();
  const failing = new Set<FakeOp>();
  let delayMs = 0;
  let delayLeft = 0;
  let uploadCalls = 0;
  let deleteCalls = 0;

  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  return {
    provider: "fake",
    files,
    get uploadCalls() {
      return uploadCalls;
    },
    get deleteCalls() {
      return deleteCalls;
    },
    originalUrl: (key) => `https://res.cloudinary.com/${FAKE_CLOUD_NAME}/image/upload/${key}.webp`,
    has: (key) => files.has(key),
    failNext: (op) => void failing.add(op),
    delayNextUpload: (ms, count = 1) => {
      delayMs = ms;
      delayLeft = count;
    },
    reset: () => {
      files.clear();
      failing.clear();
      delayMs = 0;
      delayLeft = 0;
      uploadCalls = 0;
      deleteCalls = 0;
    },
    async upload(key, data, { timeoutMs }) {
      uploadCalls++;
      const delay = delayLeft > 0 ? delayMs : 0;
      if (delayLeft > 0) delayLeft--;
      if (delay > 0) {
        if (delay > timeoutMs) {
          await wait(timeoutMs);
          throw new StorageError("TIMEOUT");
        }
        await wait(delay);
      }
      if (failing.delete("upload")) throw new StorageError("UPLOAD", 500, "FakeError");
      files.set(key, Buffer.from(data));
    },
    async delete(key) {
      deleteCalls++;
      if (failing.delete("delete")) throw new StorageError("DELETE", 500, "FakeError");
      return files.delete(key) ? "deleted" : "not_found";
    },
  };
};
