import { apiFetch } from "@/lib/api";
import type { MyCheckInCodeResponse, VerifyCheckInCodeResponse } from "./types";

// Gọi API mã QR check-in. Cả hai không cache (mã và thẻ đơn là dữ liệu cá nhân).

export const fetchMyCheckInCode = (
  bookingId: number,
  signal?: AbortSignal,
): Promise<MyCheckInCodeResponse> =>
  apiFetch<MyCheckInCodeResponse>(`/api/me/bookings/${bookingId}/check-in-code`, {
    signal,
    cache: "no-store",
  });

export const verifyCheckInCode = (
  code: string,
  signal?: AbortSignal,
): Promise<VerifyCheckInCodeResponse> =>
  apiFetch<VerifyCheckInCodeResponse>("/api/staff/check-in-codes/verify", {
    method: "POST",
    json: { code },
    signal,
    cache: "no-store",
  });
