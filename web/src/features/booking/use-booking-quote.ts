"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { availabilityKey } from "@/features/browse/api";
import { bookingContextKey, useQuote, type QuoteParams } from "./api";
import { errorCode } from "./errors";
import { toInstantRange } from "./options";
import type { Quote } from "./types";

// Báo giá cho lựa chọn hiện tại (design booking 4.4, 4.5). Tách khỏi BookingForm (review Nên sửa 4).

type Args = {
  courtId: number | null;
  date: string;
  start: string | null;
  duration: number;
  slug: string;
  contextCourtId: number;
  /** OUT_OF_BOOKING_WINDOW của báo giá (đồng hồ máy khách lệch): về hôm nay. */
  onOutOfWindow: () => void;
};

type SlotErrorArgs = {
  slug: string;
  date: string;
  contextCourtId: number;
  /** OUT_OF_BOOKING_WINDOW (đồng hồ máy khách lệch): về hôm nay. */
  onOutOfWindow: () => void;
};

/**
 * Lỗi nghiệp vụ của báo giá / xem trước chuỗi: làm tươi dữ liệu liên quan (design 4.5). Chỉ gọi
 * invalidate (không đổi state ở đây); lưới mới tự làm giờ / sân không hợp lệ bị bỏ chọn qua phần
 * chuẩn hoá lựa chọn.
 */
export function useSlotErrorEffects(
  query: { isError: boolean; error: unknown },
  { slug, date, contextCourtId, onOutOfWindow }: SlotErrorArgs,
) {
  const queryClient = useQueryClient();
  const code = query.isError ? errorCode(query.error) : null;
  useEffect(() => {
    if (code === "PAST_TIME" || code === "COURT_UNAVAILABLE") {
      void queryClient.invalidateQueries({ queryKey: availabilityKey(slug, date) });
    }
    if (code === "NOT_FOUND") {
      void queryClient.invalidateQueries({ queryKey: bookingContextKey(contextCourtId) });
    }
  }, [code, queryClient, slug, date, contextCourtId]);

  // OUT_OF_BOOKING_WINDOW: điều chỉnh trong render, một lần cho mỗi lỗi
  const [seenError, setSeenError] = useState<unknown>(null);
  if (query.isError && query.error !== seenError) {
    setSeenError(query.error);
    if (code === "OUT_OF_BOOKING_WINDOW") onOutOfWindow();
  }
}

export function useBookingQuote({
  courtId,
  date,
  start,
  duration,
  slug,
  contextCourtId,
  onOutOfWindow,
}: Args) {
  const params: QuoteParams | null =
    courtId !== null && start !== null
      ? { courtId, ...toInstantRange(date, start, duration) }
      : null;
  const quote = useQuote(params);
  // Báo giá của sân khác (vừa đổi sân) không dùng làm tổng tạm
  const quoteData: Quote | undefined =
    params && quote.data && quote.data.courtId === params.courtId ? quote.data : undefined;
  const quoteReady =
    params !== null &&
    quoteData !== undefined &&
    !quote.isPlaceholderData &&
    !quote.isError &&
    quoteData.startAt === params.startAt &&
    quoteData.endAt === params.endAt;

  useSlotErrorEffects(quote, { slug, date, contextCourtId, onOutOfWindow });

  return { params, quote, quoteData, quoteReady };
}
