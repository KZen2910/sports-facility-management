"use client";

import { adminFetch } from "@/features/venues/api";
import { XLSX_MIME } from "@/features/excel-export/download";
import type { ConfirmResult, PreviewData } from "./types";

// Gọi 3 API nhập Excel (design excel-import 3). Quyền thật do API kiểm tra; adminFetch chuyển /login
// khi phiên hết. File gửi dạng BYTE THÔ (không multipart): tên file không đi vào URL hay header.

type DataResponse<T> = { data: T };

const base = "/api/admin/imports";

export const templateUrl = (venueId: number): string => `${base}/venues/${venueId}/template`;

/** Xem trước: body là chính `File`, Content-Type là MIME xlsx. */
export async function uploadPreview(
  venueId: number,
  file: File,
  signal?: AbortSignal,
): Promise<PreviewData> {
  const { data } = await adminFetch<DataResponse<PreviewData>>(
    `${base}/venues/${venueId}/preview`,
    { method: "POST", body: file, headers: { "Content-Type": XLSX_MIME }, signal },
  );
  return data;
}

/** Xác nhận chỉ gửi `previewId` (BR-08): không gửi lại dữ liệu từ trình duyệt. */
export async function confirmImport(previewId: string): Promise<ConfirmResult> {
  const { data } = await adminFetch<DataResponse<ConfirmResult>>(`${base}/confirm`, {
    method: "POST",
    json: { previewId },
  });
  return data;
}
