import { INVALID_RESPONSE, NETWORK_ERROR, ApiError, isErrorBody, readJson } from "@/lib/api";
import { fallbackFileName, resolveFileName } from "./filename";

// Tải file .xlsx bằng fetch + đọc stream + Blob (design excel-export 4.1), không dùng link trực tiếp:
// cookie phiên httpOnly tự đi kèm, lỗi JSON 4xx / 5xx trước byte đầu đọc được thành câu tiếng Việt, và
// file chỉ được lưu khi đã nhận ĐỦ byte (kiểm phần kết thúc của file zip). Server huỷ socket giữa
// chừng thì reader ném lỗi → INTERRUPTED, không lưu gì.

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const EXPORT_PATH = "/api/admin/exports/bookings";
/** Mã lỗi do frontend tự đặt: file nhận về thiếu / đứt giữa chừng (AC-05.4). */
export const EXPORT_INTERRUPTED = "EXPORT_INTERRUPTED";
/** Chờ trước khi thu hồi địa chỉ blob, đủ để trình duyệt bắt đầu lưu. */
export const REVOKE_DELAY_MS = 1000;

export type ExportSort = "start_asc" | "start_desc";
export type ExportStatus = "PENDING" | "CONFIRMED" | "CHECKED_IN" | "CANCELLED";

export type ExportFilters = {
  from: string;
  to: string;
  venueId?: number;
  courtId?: number;
  status?: ExportStatus;
  q?: string;
  sort?: ExportSort;
};

/** URL gọi API: chỉ các tham số có giá trị, đã mã hoá; không bao giờ có page, id, recurringId, customerId. */
export function buildExportUrl(filters: ExportFilters): string {
  const params = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.venueId !== undefined) {
    params.set("venueId", String(filters.venueId));
    if (filters.courtId !== undefined) params.set("courtId", String(filters.courtId));
  }
  if (filters.status !== undefined) params.set("status", filters.status);
  if (filters.q !== undefined && filters.q !== "") params.set("q", filters.q);
  if (filters.sort !== undefined) params.set("sort", filters.sort);
  return `${EXPORT_PATH}?${params.toString()}`;
}

export type DownloadedFile = { blob: Blob; fileName: string };

export type DownloadOptions = {
  signal?: AbortSignal;
  /** Tổng số byte đã nhận (không có Content-Length nên không tính được %). */
  onBytes?: (total: number) => void;
  /** Tên file khi header không có tên hợp lệ. */
  fallbackName: string;
};

const interrupted = () =>
  new ApiError(0, EXPORT_INTERRUPTED, "Xuất file bị gián đoạn, vui lòng thử lại");

const abortError = () => new DOMException("Đã huỷ", "AbortError");

// Chữ ký "End Of Central Directory" của zip: 50 4B 05 06. exceljs không ghi chú thích nên bản ghi
// này nằm đúng 22 byte cuối file; file bị cắt cụt thì không có.
const EOCD_SIGNATURE = [0x50, 0x4b, 0x05, 0x06] as const;
const EOCD_SIZE = 22;

/** 22 byte cuối của các đoạn nối nhau có bắt đầu bằng chữ ký EOCD không. */
export function endsWithZipEnd(chunks: readonly Uint8Array[], total: number): boolean {
  if (total < EOCD_SIZE) return false;
  const start = total - EOCD_SIZE;
  const head: number[] = [];
  let offset = 0;
  for (const chunk of chunks) {
    const end = offset + chunk.length;
    for (
      let i = Math.max(start, offset);
      i < Math.min(start + EOCD_SIGNATURE.length, end);
      i += 1
    ) {
      head.push(chunk[i - offset]);
    }
    offset = end;
    if (offset >= start + EOCD_SIGNATURE.length) break;
  }
  return EOCD_SIGNATURE.every((byte, index) => head[index] === byte);
}

async function errorFromResponse(response: Response): Promise<ApiError> {
  const body = await readJson(response);
  if (isErrorBody(body)) {
    const { code, message, details } = body.error;
    return new ApiError(response.status, code, message, details);
  }
  // Proxy / nền tảng trả trang HTML, hoặc 200 nhưng không phải file xlsx
  return new ApiError(response.status, INVALID_RESPONSE, "Máy chủ trả về phản hồi không hợp lệ");
}

/** Gọi API, nhận đủ file rồi trả Blob + tên file. Ném ApiError (kể cả NETWORK_ERROR, EXPORT_INTERRUPTED) hoặc AbortError. */
export async function fetchXlsx(url: string, options: DownloadOptions): Promise<DownloadedFile> {
  const { signal, onBytes, fallbackName } = options;
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "include",
      signal,
      headers: { Accept: XLSX_MIME },
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError(0, NETWORK_ERROR, "Không kết nối được tới máy chủ");
  }

  const contentType = response.headers.get("Content-Type") ?? "";
  if (!response.ok || !contentType.toLowerCase().startsWith(XLSX_MIME)) {
    throw await errorFromResponse(response);
  }
  if (!response.body) throw interrupted();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      if (signal?.aborted) throw abortError();
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
      onBytes?.(total);
    }
  } catch (cause) {
    await reader.cancel().catch(() => undefined);
    if (signal?.aborted || (cause instanceof DOMException && cause.name === "AbortError")) {
      throw abortError();
    }
    throw interrupted();
  }

  if (!endsWithZipEnd(chunks, total)) throw interrupted();
  return {
    blob: new Blob(chunks as BlobPart[], { type: XLSX_MIME }),
    fileName: resolveFileName(response.headers.get("Content-Disposition"), fallbackName),
  };
}

/** Lưu Blob thành file: thẻ <a download> tạm, rồi thu hồi địa chỉ blob sau REVOKE_DELAY_MS. */
export function saveBlob({ blob, fileName }: DownloadedFile): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), REVOKE_DELAY_MS);
}

/** Tải rồi lưu file. Trả tên file đã lưu. */
export async function downloadXlsx(
  filters: ExportFilters,
  options: Omit<DownloadOptions, "fallbackName"> & { fallbackName?: string } = {},
): Promise<string> {
  const file = await fetchXlsx(buildExportUrl(filters), {
    ...options,
    fallbackName: options.fallbackName ?? fallbackFileName(filters.from, filters.to),
  });
  saveBlob(file);
  return file.fileName;
}
