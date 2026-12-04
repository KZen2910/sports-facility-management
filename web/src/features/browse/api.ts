"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { Availability } from "./types";

// Lưới giờ trống gọi từ trình duyệt qua rewrites /api (proxy.ts gắn khoá + IP người dùng). Luôn tươi
// (AC-04.8, ADR-0006): staleTime 0, tải lại khi mở trang / quay lại tab. Đổi ngày giữ lưới cũ (mờ)
// tới khi có lưới mới để bố cục không nhảy.

export const availabilityKey = (slug: string, date: string) =>
  ["public", "availability", slug, date] as const;

/** Mọi ngày của một cụm: chuỗi định kỳ đổi lưới của nhiều ngày cùng lúc. */
export const venueAvailabilityKey = (slug: string) => ["public", "availability", slug] as const;

export function useAvailability(slug: string, date: string) {
  return useQuery({
    queryKey: availabilityKey(slug, date),
    queryFn: async ({ signal }): Promise<Availability> => {
      const body = await apiFetch<{ data: Availability }>(
        `/api/venues/${encodeURIComponent(slug)}/availability?date=${date}`,
        { signal, cache: "no-store" },
      );
      return body.data;
    },
    staleTime: 0,
    refetchOnMount: "always",
    // Tự tải lại khi quay lại tab, KHÔNG qua bộ gộp của real-time (use-slots-realtime.ts nêu lý do)
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });
}
