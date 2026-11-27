"use client";

import { useEffect, useRef } from "react";
import { toast } from "@/lib/toast";
import { useVenue, useVenueList } from "@/features/venues/api";
import { isApiError } from "@/lib/api";
import { PRICING_ERROR_MESSAGES } from "./errors";
import { pickItem, type PricingUrlState } from "./nav";

/** Ô chọn cụm sân lấy tối đa 50 cụm (TL-1). */
export const VENUE_PAGE_SIZE = 50;

/** Báo "Không tìm thấy …" một lần cho mỗi mã sai trên URL rồi về mục đầu tiên (TC-135). */
function useFallback(missing: boolean, key: string, message: string, fallback: () => void) {
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!missing || handled.current === key) return;
    handled.current = key;
    toast.error(message);
    fallback();
  });
}

/**
 * Cụm sân + sân con đang chọn trên trang bảng giá, đọc từ URL (`venueId`, `courtId`). Mã sai / không
 * còn → báo "Không tìm thấy …" và về mục đầu tiên. Cụm trên URL nằm ngoài 50 cụm đầu (TL-1) thì vẫn
 * tin URL; API chi tiết cụm sẽ kiểm tra.
 */
export function useCourtSelection(
  state: PricingUrlState,
  navigate: (next: Partial<PricingUrlState>) => void,
) {
  const venues = useVenueList({ q: "", status: "all", page: 1, pageSize: VENUE_PAGE_SIZE });
  const list = venues.data?.data ?? [];
  const total = venues.data?.meta.total ?? 0;

  const picked = pickItem(list, state.venueId);
  const trustUrl = state.venueId !== null && picked.missing && total > list.length;
  const venueId = trustUrl ? (state.venueId ?? undefined) : picked.item?.id;
  const venueMissing = venues.isSuccess && picked.missing && !trustUrl && list.length > 0;

  const venue = useVenue(venueId ?? 0, venueId !== undefined);
  // BAD_REQUEST: mã cụm trên URL vượt giới hạn của API, coi như không tìm thấy
  const venueNotFound =
    venue.isError &&
    isApiError(venue.error) &&
    (venue.error.code === "VENUE_NOT_FOUND" || venue.error.code === "BAD_REQUEST");

  useFallback(
    venueMissing || venueNotFound,
    `venue-${state.venueId}`,
    PRICING_ERROR_MESSAGES.VENUE_NOT_FOUND ?? "",
    () => navigate({ venueId: null, courtId: null }),
  );

  const courts = venue.data?.courts;
  const court = courts ? pickItem(courts, state.courtId) : undefined;
  useFallback(
    !!court?.missing && courts !== undefined && courts.length > 0,
    `court-${state.courtId}`,
    PRICING_ERROR_MESSAGES.COURT_NOT_FOUND ?? "",
    () => navigate({ courtId: court?.item?.id ?? null }),
  );

  // Cụm lấy theo URL (ngoài 50 cụm đầu) vẫn hiện trong ô chọn
  const pickerVenues =
    trustUrl && venue.data && !list.some((v) => v.id === venue.data.id)
      ? [...list, venue.data]
      : list;

  /** Sân con đang xem; undefined khi chưa tải xong hoặc mã trên URL đang được thay. */
  const courtId = court?.item && !court.missing ? court.item.id : undefined;

  return {
    venues,
    venue,
    venueId,
    venueNotFound,
    pickerVenues,
    courts,
    pickedCourtId: court?.item?.id,
    courtId,
  };
}
