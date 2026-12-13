import { env } from "../../config/env";
import { Prisma } from "../../generated/prisma/client";
import { logger } from "../../lib/logger";
import { imageStorage as defaultStorage } from "../../lib/media";
import { type ImageStorage, StorageError } from "../../lib/media/imageStorage";
import { prisma } from "../../lib/prisma";
import { createExclusiveRunner } from "../chat/chat.maintenance";

// Job dọn ảnh chạy TRONG API (media-upload design 2.9, BR-06), cùng kiểu chat.maintenance: khởi động ở
// server.ts (không ở app.ts để test không tự chạy), mỗi 60 phút, unref(). Mọi câu có điều kiện nên
// nhiều instance chạy cùng lúc vẫn đúng. Mốc thời gian tính bằng UTC_TIMESTAMP(3) của DB (cột lưu UTC),
// không trộn giờ máy API. Cụm ngừng hoạt động: không làm gì, ảnh vẫn ATTACHED (BR-06 c).

export const MEDIA_MAINTENANCE_INTERVAL_MS = 60 * 60_000;
export const MEDIA_MAINTENANCE_BATCH = 50;
const DEFAULT_FIRST_RUN_DELAY_MS = env.NODE_ENV === "test" ? null : 3 * 60_000;

type Candidate = { id: number; storageKey: string; status: string };

// Điều kiện "quá hạn" theo trạng thái. Dùng cho cả bước chọn ứng viên lẫn UPDATE nhận việc.
const NOW = Prisma.sql`UTC_TIMESTAMP(3)`;
const dueCondition = (status: string): Prisma.Sql | null => {
  switch (status) {
    case "UPLOADING": // tiến trình chết giữa chừng sau INSERT
      return Prisma.sql`status = 'UPLOADING' AND created_at < ${NOW} - INTERVAL 1 HOUR`;
    case "PENDING": // tải lên mà không lưu vào cụm
      return Prisma.sql`status = 'PENDING' AND created_at < ${NOW} - INTERVAL 24 HOUR`;
    case "DETACHED": // bị gỡ khỏi cụm
      return Prisma.sql`status = 'DETACHED' AND detached_at < ${NOW} - INTERVAL 24 HOUR`;
    case "DELETING": // lần xoá trước lỗi giữa chừng
      return Prisma.sql`status = 'DELETING' AND updated_at < ${NOW} - INTERVAL 10 MINUTE`;
    default:
      return null;
  }
};

export type MediaMaintenanceResult = { candidates: number; deleted: number; failed: number };

const errorInfo = (err: unknown) =>
  err instanceof StorageError
    ? { kind: err.kind, httpCode: err.httpCode, causeName: err.causeName }
    : { causeName: err instanceof Error ? err.name : "unknown" };

export const runMediaMaintenance = async (
  storage: ImageStorage | null = defaultStorage,
): Promise<MediaMaintenanceResult> => {
  const result: MediaMaintenanceResult = { candidates: 0, deleted: 0, failed: 0 };
  if (storage === null) return result;

  const candidates = await prisma.$queryRaw<Candidate[]>`
    SELECT id, storage_key AS storageKey, status FROM media_assets
    WHERE (${dueCondition("UPLOADING")})
      OR (${dueCondition("PENDING")})
      OR (${dueCondition("DETACHED")})
      OR (${dueCondition("DELETING")})
    ORDER BY id LIMIT ${MEDIA_MAINTENANCE_BATCH}`;
  result.candidates = candidates.length;

  for (const candidate of candidates) {
    // Từng ảnh độc lập: một ảnh lỗi không chặn ảnh khác
    try {
      const due = dueCondition(candidate.status);
      if (!due) continue;
      // Nhận việc bằng UPDATE có điều kiện (ADR-0009): 0 dòng = vừa được gắn lại / job khác đã nhận
      const claimed = await prisma.$executeRaw`
        UPDATE media_assets SET status = 'DELETING', updated_at = ${NOW}
        WHERE id = ${candidate.id} AND ${due}`;
      if (claimed === 0) continue;

      await storage.delete(candidate.storageKey); // deleted hoặc not_found đều là xong
      await prisma.$executeRaw`
        DELETE FROM media_assets WHERE id = ${candidate.id} AND status = 'DELETING'`;
      result.deleted++;
    } catch (err) {
      // Giữ DELETING, lần sau thử lại. Chỉ log mã / tên lỗi, không message của SDK
      result.failed++;
      logger.warn(
        { event: "media.maintenance", mediaId: candidate.id, ...errorInfo(err) },
        "media.maintenance xoá ảnh lỗi",
      );
    }
  }
  return result;
};

// Gọi ở server.ts. Chưa bật dịch vụ ảnh (storage null) thì không làm gì.
export const startMediaMaintenance = (
  storage: ImageStorage | null = defaultStorage,
  intervalMs = MEDIA_MAINTENANCE_INTERVAL_MS,
  run: () => Promise<unknown> = () => runMediaMaintenance(storage),
  firstRunDelayMs: number | null = DEFAULT_FIRST_RUN_DELAY_MS,
) => {
  if (storage === null) return { stop: () => {}, tick: async () => false };
  const tick = createExclusiveRunner(run);
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  // Chạy một lần sau khi khởi động: API trên Railway hay khởi động lại, nếu chỉ chờ đủ 60 phút thì job
  // có thể không bao giờ tới lượt. Test không chạy (NODE_ENV=test → null) để không đụng DB test.
  const first =
    firstRunDelayMs === null ? null : setTimeout(() => void tick(), firstRunDelayMs).unref();
  return {
    stop: () => {
      clearInterval(timer);
      if (first) clearTimeout(first);
    },
    tick,
  };
};
