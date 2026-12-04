"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { availabilityKey, venueAvailabilityKey } from "@/features/browse/api";
import { MY_BOOKINGS_KEY } from "@/features/my-bookings/api";
import { apiFetch } from "@/lib/api";
import { errorCode } from "./errors";
import type {
  Booking,
  BookingContext,
  CreateBookingBody,
  CreateRecurringBody,
  InstantRange,
  Quote,
  RecurringPreview,
  RecurringPreviewParams,
  RecurringView,
} from "./types";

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

/** Mọi báo giá (dùng để invalidate khi bảng giá đổi, realtime-slots scope venue). */
export const quotePrefixKey = ["booking", "quote"] as const;

export const quoteKey = (p: QuoteParams) =>
  [...quotePrefixKey, p.courtId, p.startAt, p.endAt] as const;

/** Chờ khách ngừng bấm (đổi thời lượng / giờ liên tục) rồi mới gọi báo giá (gợi ý 12). */
export const QUOTE_DEBOUNCE_MS = 200;

const paramsKey = (p: QuoteParams | null): string | null =>
  p ? `${p.courtId}|${p.startAt}|${p.endAt}` : null;

function parseParamsKey(key: string): QuoteParams {
  const [courtId, startAt, endAt] = key.split("|");
  return { courtId: Number(courtId), startAt, endAt };
}

/**
 * Khoá sau khi đứng yên `delay` ms. So theo chuỗi (object tham số được dựng lại mỗi render). Về null
 * thì trả null ngay (không cần chờ để tắt query).
 */
function useDebouncedKey(key: string | null, delay: number): string | null {
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    if (key === settled) return;
    const timer = setTimeout(() => setSettled(key), delay);
    return () => clearTimeout(timer);
  }, [key, settled, delay]);
  return key === null ? null : settled;
}

/** Báo giá từ máy chủ (không tự tính giá ở trình duyệt, BR-07). `params` null → chưa đủ lựa chọn. */
export function useQuote(input: QuoteParams | null) {
  const settled = useDebouncedKey(paramsKey(input), QUOTE_DEBOUNCE_MS);
  const params = settled === null ? null : parseParamsKey(settled);
  return useQuery({
    queryKey: params ? quoteKey(params) : [...quotePrefixKey, "none"],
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

// --- Đặt định kỳ (design recurring-booking 4.3) -------------------------------------------------

export const RECURRING_PREVIEW_KEY = ["booking", "recurring-preview"] as const;

export const recurringPreviewKey = (p: RecurringPreviewParams) =>
  [...RECURRING_PREVIEW_KEY, p.courtId, p.startAt, p.endAt, p.weeks] as const;

const previewParamsKey = (p: RecurringPreviewParams | null): string | null =>
  p ? `${paramsKey(p)}|${p.weeks}` : null;

function parsePreviewParamsKey(key: string): RecurringPreviewParams {
  const weeks = key.slice(key.lastIndexOf("|") + 1);
  return { ...parseParamsKey(key), weeks: Number(weeks) };
}

/** Từng buổi + tình trạng + giá từ máy chủ. `input` null → không gọi (Một lần / chưa đủ lựa chọn). */
export function useRecurringPreview(input: RecurringPreviewParams | null) {
  const settled = useDebouncedKey(previewParamsKey(input), QUOTE_DEBOUNCE_MS);
  const params = settled === null ? null : parsePreviewParamsKey(settled);
  return useQuery({
    queryKey: params ? recurringPreviewKey(params) : [...RECURRING_PREVIEW_KEY, "none"],
    queryFn: async ({ signal }): Promise<RecurringPreview> => {
      if (!params) throw new Error("unreachable");
      const query = new URLSearchParams({
        courtId: String(params.courtId),
        startAt: params.startAt,
        endAt: params.endAt,
        weeks: String(params.weeks),
      });
      const body = await apiFetch<{ data: RecurringPreview }>(
        `/api/recurring-bookings/preview?${query}`,
        { signal, cache: "no-store" },
      );
      return body.data;
    },
    enabled: params !== null,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });
}

/** Sau các mã này tình trạng các buổi / lưới đã khác ảnh chụp trên trang: tải lại. */
const REFRESH_SERIES_CODES = new Set([
  "BOOKING_CONFLICT",
  "PRICE_CHANGED",
  "PAST_TIME",
  "ALREADY_BOOKED",
]);

export function useCreateRecurring(slug: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: RECURRING_PREVIEW_KEY }),
      // Cả cụm: các buổi sau cũng nằm trong dải 14 ngày của lưới
      queryClient.invalidateQueries({ queryKey: venueAvailabilityKey(slug) }),
    ]);

  return useMutation({
    mutationFn: async (body: CreateRecurringBody): Promise<RecurringView> => {
      const res = await apiFetch<{ data: RecurringView }>("/api/recurring-bookings", {
        method: "POST",
        json: body,
      });
      return res.data;
    },
    onSuccess: () => {
      void refresh();
      void queryClient.invalidateQueries({ queryKey: MY_BOOKINGS_KEY });
    },
    onError: (error) => {
      const code = errorCode(error);
      if (code !== null && REFRESH_SERIES_CODES.has(code)) void refresh();
    },
  });
}
