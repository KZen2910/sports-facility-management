import { v2 as cloudinary } from "cloudinary";
import { type ImageStorage, StorageError } from "./imageStorage";

// Cloudinary sau interface ImageStorage (design 3.3). Lỗi SDK chỉ giữ http_code + tên lỗi, KHÔNG giữ
// message (có thể chứa chữ ký hoặc khoá). Khoá chỉ nằm trong tiến trình API.

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string };

const errorInfo = (err: unknown): { httpCode?: number; name?: string } => {
  if (typeof err !== "object" || err === null) return {};
  const httpCode =
    "http_code" in err && typeof err.http_code === "number" ? err.http_code : undefined;
  const name = err instanceof Error ? err.name : undefined;
  return {
    ...(httpCode === undefined ? {} : { httpCode }),
    ...(name === undefined ? {} : { name }),
  };
};

export const createCloudinaryStorage = (cfg: CloudinaryConfig): ImageStorage => {
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });

  return {
    provider: "cloudinary",
    originalUrl: (key) => `https://res.cloudinary.com/${cfg.cloudName}/image/upload/${key}.webp`,

    upload: (key, data, { timeoutMs }) =>
      new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (err?: StorageError) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (err) reject(err);
          else resolve();
        };
        const timer = setTimeout(() => finish(new StorageError("TIMEOUT")), timeoutMs);
        try {
          const stream = cloudinary.uploader.upload_stream(
            {
              public_id: key,
              resource_type: "image",
              type: "upload",
              overwrite: false,
              invalidate: false,
            },
            (err) => {
              if (err) {
                const info = errorInfo(err);
                finish(new StorageError("UPLOAD", info.httpCode, info.name));
              } else finish();
            },
          );
          stream.on("error", (err: unknown) => {
            const info = errorInfo(err);
            finish(new StorageError("UPLOAD", info.httpCode, info.name));
          });
          stream.end(data);
        } catch (err) {
          const info = errorInfo(err);
          finish(new StorageError("UPLOAD", info.httpCode, info.name));
        }
      }),

    async delete(key) {
      try {
        const result = (await cloudinary.uploader.destroy(key, {
          resource_type: "image",
          invalidate: true,
        })) as { result?: string };
        if (result.result === "not found") return "not_found";
        if (result.result === "ok") return "deleted";
        throw new StorageError("DELETE");
      } catch (err) {
        if (err instanceof StorageError) throw err;
        const info = errorInfo(err);
        throw new StorageError("DELETE", info.httpCode, info.name);
      }
    },
  };
};
