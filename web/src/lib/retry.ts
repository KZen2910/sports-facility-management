import { isApiError } from "@/lib/api";

/**
 * Quy tắc thử lại dùng chung cho TanStack Query: lỗi 4xx (sai dữ liệu, không có quyền, trùng giờ,
 * quá giới hạn...) gọi lại cũng không khác nên không thử lại; lỗi mạng (status 0) và 5xx thử lại tối đa
 * `maxRetries` lần.
 */
export function retryUnlessClientError(maxRetries: number) {
  return (failureCount: number, error: unknown): boolean => {
    if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
    return failureCount < maxRetries;
  };
}
