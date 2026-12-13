import { type InFlightLock, createInFlightLock } from "../../lib/inFlightLock";
import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";
import { MEDIA_MESSAGES } from "./media.messages";

// Mỗi tài khoản 1 lần xử lý ảnh đang chạy (429 MEDIA_UPLOAD_IN_PROGRESS), toàn hệ thống tối đa 2
// (503 SERVER_BUSY): sharp tốn RAM / CPU dùng chung tiến trình với đặt sân (design 2.3).
export type MediaLock = InFlightLock;

export const createMediaLock = (max: number = MEDIA_LIMITS.maxConcurrent): MediaLock =>
  createInFlightLock({
    perUser: 1,
    global: max,
    status: 429,
    code: "MEDIA_UPLOAD_IN_PROGRESS",
    message: MEDIA_MESSAGES.inProgress,
  });

export const mediaLock = createMediaLock();
