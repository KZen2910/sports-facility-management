// Gọi API Express qua đường dẫn tương đối /api/... (Next rewrites chuyển tiếp, ADR-0002).
// Cookie phiên httpOnly đi kèm tự động; JavaScript không đọc được token.
// Lỗi từ API có dạng { error: { code, message, details? } } và được ném thành ApiError.

/** Mã lỗi do frontend tự đặt khi không nhận được phản hồi hợp lệ từ API. */
export const NETWORK_ERROR = "NETWORK_ERROR";
export const INVALID_RESPONSE = "INVALID_RESPONSE";
/** Mã lỗi API trả khi vượt rate limit (HTTP 429). */
export const TOO_MANY_REQUESTS = "TOO_MANY_REQUESTS";

export class ApiError extends Error {
  constructor(
    /** Mã HTTP; 0 khi không kết nối được tới máy chủ. */
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError;

type ErrorBody = { error: { code: string; message: string; details?: unknown } };

export function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== "object" || body === null || !("error" in body)) return false;
  const { error } = body;
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    "message" in error &&
    typeof error.message === "string"
  );
}

export type ApiFetchOptions = Omit<RequestInit, "body"> & {
  /** Dữ liệu gửi đi dạng JSON (tự thêm header Content-Type). */
  json?: unknown;
  /** Body thô (FormData...) khi không gửi JSON. */
  body?: RequestInit["body"];
};

export async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Gọi API và trả về body JSON khi thành công (undefined nếu 204 / body rỗng).
 * Ném ApiError khi API trả lỗi, phản hồi không đúng định dạng, hoặc lỗi mạng.
 * Kiểu T chỉ là khai báo, không được kiểm tra lúc chạy.
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { json, headers, ...init } = options;
  const finalHeaders = new Headers(headers);
  if (!finalHeaders.has("Accept")) finalHeaders.set("Accept", "application/json");

  let body = init.body;
  if (json !== undefined) {
    finalHeaders.set("Content-Type", "application/json");
    body = JSON.stringify(json);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      body,
      headers: finalHeaders,
      credentials: "include",
    });
  } catch (cause) {
    // Huỷ request (TanStack Query huỷ khi rời trang) giữ nguyên lỗi gốc để thư viện nhận ra.
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError(0, NETWORK_ERROR, "Không kết nối được tới máy chủ");
  }

  const data = await readJson(response);

  if (!response.ok) {
    if (isErrorBody(data)) {
      const { code, message, details } = data.error;
      throw new ApiError(response.status, code, message, details);
    }
    // Ví dụ API chưa chạy (proxy trả trang lỗi HTML) hoặc lỗi 502 từ nơi deploy.
    throw new ApiError(response.status, INVALID_RESPONSE, "Máy chủ trả về phản hồi không hợp lệ");
  }

  return data as T;
}
