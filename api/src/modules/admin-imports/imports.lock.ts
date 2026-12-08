import type { Response } from "express";
import { type InFlightLock, createInFlightLock, takeInFlightLock } from "../../lib/inFlightLock";
import { IMPORT_LIMITS, IMPORT_MESSAGES } from "./imports.messages";

// Khoá "đang đọc file" (design excel-import 3.1, TL-8): mỗi tài khoản 1 lần đọc → 429
// IMPORT_IN_PROGRESS; toàn hệ thống tối đa 2 → 503 SERVER_BUSY (đọc xlsx tốn CPU và bộ nhớ của tiến
// trình dùng chung với đặt sân). Cơ chế nhả (kể cả client ngắt sớm) ở lib/inFlightLock.ts.

export type ImportLock = InFlightLock;

export const createImportLock = (max: number = IMPORT_LIMITS.maxConcurrentReads): ImportLock =>
  createInFlightLock({
    perUser: 1,
    global: max,
    status: 429,
    code: "IMPORT_IN_PROGRESS",
    message: IMPORT_MESSAGES.readInProgress,
  });

export const takeImportLock = (res: Response): (() => void) => takeInFlightLock(res);

export const importLock = createImportLock();
