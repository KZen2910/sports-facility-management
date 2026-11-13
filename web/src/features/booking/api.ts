"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { availabilityKey } from "@/features/browse/api";
import { apiFetch } from "@/lib/api";
import { errorCode } from "./errors";
import type { Booking, BookingContext, CreateBookingBody, InstantRange, Quote } from "./types";

// Dữ liệu của trang đặt sân (design booking 4.4). Lưới giờ dùng lại useAvailability của browse
// (cùng query key với trang cụm sân → đặt xong invalidate một chỗ, cả hai trang đều tươi).

export const bookingContextKey = (courtId: number) => ["booking", "context", courtId] as const;

export function useBookingContext(courtId: number | null) {
  return useQuery({
    queryKey: bookingContextKey(courtId ?? 0),
    queryFn: async ({ signal }): Promise<BookingContext> => {
      const body = await apiFetch<{ data: BookingContext }>(
        `/api/courts/${courtId}/booking-context`,
        { signal, cache: "no-store" },
      );
      return body.data;
    },
    // courtId sai trên URL: không gọi API (design 4.1)
    enabled: courtId !== null,
    staleTime: 60_000,
  });
}

export type QuoteParams = InstantRange & { courtId: number };

export const quoteKey = (p: QuoteParams) =>
  ["booking", "quote", p.courtId, p.startAt, p.endAt] as const;

/** Chờ khách ngừng bấm (đổi thời lượng / giờ liên tục) rồi mới gọi báo giá (gợi ý 12). */
export const QUOTE_DEBOUNCE_MS = 200;

const paramsKey = (p: QuoteParams | null): string | null =>
  p ? `${p.courtId}|${p.startAt}|${p.endAt}` : null;

function parseParamsKey(key: string): QuoteParams {
  const [courtId, startAt, endAt] = key.split("|");
  return { courtId: Number(courtId), startAt, endAt };
}

/**
 * Giá trị `params` sau khi đứng yên `delay` ms. So theo chuỗi khoá (object `params` được dựng lại
 * mỗi render). Về null thì trả null ngay (không cần chờ để tắt query).
 */
function useDebouncedParams(params: QuoteParams | null, delay: number): QuoteParams | null {
  const key = paramsKey(params);
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    if (key === settled) return;
    const timer = setTimeout(() => setSettled(key), delay);
    return () => clearTimeout(timer);
  }, [key, settled, delay]);
  if (key === null || settled === null) return null;
  return key === settled ? params : parseParamsKey(settled);
}

/** Báo giá từ máy chủ (không tự tính giá ở trình duyệt, BR-07). `params` null → chưa đủ lựa chọn. */
export function useQuote(input: QuoteParams | null) {
  const params = useDebouncedParams(input, QUOTE_DEBOUNCE_MS);
  return useQuery({
    queryKey: params ? quoteKey(params) : ["booking", "quote", "none"],
    queryFn: async ({ signal }): Promise<Quote> => {
      if (!params) throw new Error("unreachable");
      const query = new URLSearchParams({
        courtId: String(params.courtId),
        startAt: params.startAt,
        endAt: params.endAt,
      });
      const body = await apiFetch<{ data: Quote }>(`/api/bookings/quote?${query}`, {
        signal,
        cache: "no-store",
      });
      return body.data;
    },
    enabled: params !== null,
    staleTime: 30_000,
    // Đổi lựa chọn: giữ tổng cũ tới khi có giá mới để tổng không nháy (TC-137)
    placeholderData: keepPreviousData,
  });
}

/** Sau các mã này lưới đã khác ảnh chụp trên trang: tải lại. */
const REFRESH_GRID_CODES = new Set(["BOOKING_CONFLICT", "PAST_TIME", "ALREADY_BOOKED"]);

export function useCreateBooking(slug: string | null, date: string) {
  const queryClient = useQueryClient();
  const refreshGrid = () =>
    slug ? queryClient.invalidateQueries({ queryKey: availabilityKey(slug, date) }) : undefined;

  return useMutation({
    mutationFn: async (body: CreateBookingBody): Promise<Booking> => {
      const res = await apiFetch<{ data: Booking }>("/api/bookings", {
        method: "POST",
        json: body,
      });
      return res.data;
    },
    onSuccess: () => refreshGrid(),
    onError: (error) => {
      const code = errorCode(error);
      if (code !== null && REFRESH_GRID_CODES.has(code)) refreshGrid();
    },
  });
}
