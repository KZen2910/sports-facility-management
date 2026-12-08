import { randomBytes } from "node:crypto";
import { IMPORT_LIMITS, importConfirmInProgress, importExpired } from "./imports.messages";
import type { ParsedFile } from "./xlsxReader";

// Kho bản xem trước trong bộ nhớ (design excel-import 3.5, TL-2). Bản 1 chạy một tiến trình nên một
// Map là đủ; khởi động lại API thì mất hết → 410 (chấp nhận được). Không ghi đĩa, không ghi vào DB.
//   - Mỗi tài khoản chỉ giữ MỘT bản READY (tải file khác thì bản cũ bị xoá – AC-02.4).
//   - Trần `maxPreviews` toàn hệ thống: đầy thì bỏ bản cũ nhất.
//   - `take` đồng bộ (không `await` ở giữa): hai request xác nhận song song chỉ một request qua.
//   - Sweep mỗi phút bằng setInterval(...).unref(); đồng hồ nhận từ ngoài để test không phải chờ.

export type PreviewEntry = {
  userId: number;
  venueId: number;
  parsed: ParsedFile;
  planKey: string;
  // Id các môn mà sân mới dùng (khoá FOR SHARE khi xác nhận)
  newSportIds: number[];
  expiresAt: number;
  state: "READY" | "IN_FLIGHT";
};

export type PutInput = Pick<PreviewEntry, "userId" | "venueId" | "parsed" | "planKey"> & {
  newSportIds: number[];
};

export type PreviewStore = {
  put(input: PutInput): { previewId: string; expiresAt: Date };
  // Nhận bản xem trước để xác nhận: READY → IN_FLIGHT. Không có / hết hạn / của người khác → 410;
  // đang ghi → 409
  take(previewId: string, userId: number): PreviewEntry;
  // Ghi lỗi tạm (503, 500): trả về READY để bấm thử lại khi còn hạn
  release(previewId: string): void;
  // Ghi xong hoặc IMPORT_STALE: xoá hẳn
  remove(previewId: string): void;
  // Dọn bản READY đã hết hạn (không đụng bản đang IN_FLIGHT)
  sweep(): void;
  readonly size: number;
  reset(): void;
  stop(): void;
};

export type StoreOptions = {
  now?: () => number;
  ttlMs?: number;
  max?: number;
  sweepEveryMs?: number;
};

export const newPreviewId = (): string => randomBytes(16).toString("base64url");

export const createPreviewStore = ({
  now = Date.now,
  ttlMs = IMPORT_LIMITS.previewTtlMs,
  max = IMPORT_LIMITS.maxPreviews,
  sweepEveryMs = 60_000,
}: StoreOptions = {}): PreviewStore => {
  // Map giữ thứ tự thêm vào: phần tử đầu là cũ nhất
  const entries = new Map<string, PreviewEntry>();

  // "Hết hạn" khi now >= expiresAt (QA-12)
  const isExpired = (e: PreviewEntry) => now() >= e.expiresAt;

  const sweep = () => {
    for (const [id, e] of entries) {
      if (e.state === "READY" && isExpired(e)) entries.delete(id);
    }
  };

  const timer = setInterval(sweep, sweepEveryMs);
  timer.unref();

  return {
    put({ userId, venueId, parsed, planKey, newSportIds }) {
      for (const [id, e] of entries) {
        if (e.userId === userId && e.state === "READY") entries.delete(id);
      }
      sweep();
      while (entries.size >= max) {
        const oldest = [...entries].find(([, e]) => e.state === "READY") ?? [...entries][0];
        if (!oldest) break;
        entries.delete(oldest[0]);
      }
      const previewId = newPreviewId();
      const expiresAt = now() + ttlMs;
      entries.set(previewId, {
        userId,
        venueId,
        parsed,
        planKey,
        newSportIds,
        expiresAt,
        state: "READY",
      });
      return { previewId, expiresAt: new Date(expiresAt) };
    },

    take(previewId, userId) {
      const entry = entries.get(previewId);
      if (!entry || entry.userId !== userId) throw importExpired();
      if (entry.state === "IN_FLIGHT") throw importConfirmInProgress();
      if (isExpired(entry)) {
        entries.delete(previewId);
        throw importExpired();
      }
      entry.state = "IN_FLIGHT";
      return entry;
    },

    release(previewId) {
      const entry = entries.get(previewId);
      if (entry) entry.state = "READY";
    },

    remove(previewId) {
      entries.delete(previewId);
    },

    sweep,
    get size() {
      return entries.size;
    },
    reset() {
      entries.clear();
    },
    stop() {
      clearInterval(timer);
    },
  };
};

export const previewStore = createPreviewStore();
