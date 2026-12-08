import type { Response } from "express";
import {
  type InFlightLock,
  createInFlightLock,
  isResponseClosed,
  takeInFlightLock,
} from "../../lib/inFlightLock";
import { EXPORT_MESSAGES } from "./exports.schema";

// Khoá "đang tạo file" (design excel-export 2.2, BR-08, TL-3): mỗi tài khoản tối đa 1 file đang tạo
// → 429 EXPORT_IN_PROGRESS; toàn hệ thống tối đa MAX_CONCURRENT_EXPORTS file → 503 SERVER_BUSY, để
// dành kết nối cho đặt sân (pool chỉ có 10 kết nối, mỗi file giữ 1 kết nối tới 60 giây).
// Cơ chế (vòng đời khoá, nhả khi client ngắt...) nằm ở lib/inFlightLock.ts, dùng chung với nhập Excel.

export const MAX_CONCURRENT_EXPORTS = 2;

export type ExportLock = InFlightLock;

export const createExportLock = (max: number = MAX_CONCURRENT_EXPORTS): ExportLock =>
  createInFlightLock({
    perUser: 1,
    global: max,
    status: 429,
    code: "EXPORT_IN_PROGRESS",
    message: EXPORT_MESSAGES.inProgress,
  });

export const takeExportLock = (res: Response): (() => void) => takeInFlightLock(res);
export { isResponseClosed };

export const exportLock = createExportLock();
