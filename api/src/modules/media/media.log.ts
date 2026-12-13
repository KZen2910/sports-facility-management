import type { Request } from "express";
import { logger } from "../../lib/logger";

// Một dòng `media.upload` mỗi lần tải (design 2.3): userId, mediaId, bytes trước / sau, kết quả hoặc
// error.code. KHÔNG log tên file, nội dung, khoá Cloudinary, URL ký.
export type UploadLog = {
  userId: number | null;
  purpose?: string;
  mediaId?: number;
  bytesIn?: number;
  bytesOut?: number;
  result: "OK" | string;
};

export const logUpload = (entry: UploadLog): void => {
  logger.info({ event: "media.upload", ...entry }, "media.upload");
};

export const logUploadRejected = (req: Request, code: string, bytesIn?: number): void => {
  logUpload({
    userId: req.user?.id ?? null,
    result: code,
    ...(bytesIn === undefined ? {} : { bytesIn }),
  });
};
