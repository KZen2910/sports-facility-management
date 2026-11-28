"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { STAFF_VENUES_KEY, useStaffVenues } from "./api";
import { VENUE_NOT_ASSIGNED_MESSAGE, isVenueNotFound } from "./errors";
import { pickVenue, staffHref } from "./schedule";

// Chọn cụm của /staff (design 4.1): cụm theo ?venue, về cụm mặc định + toast khi ?venue không được
// gán, bỏ cụm vừa bị API từ chối (404 VENUE_NOT_FOUND – bị gỡ giữa chừng, AC-02.5).

/** `param`: mọi giá trị `?venue` trên URL (`searchParams.getAll("venue")`). */
export function useVenueSelection(param: readonly string[]) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const paramKey = param.join("&");

  const venuesQuery = useStaffVenues();
  // Cụm vừa bị API từ chối: bỏ khỏi danh sách đang hiện (chỉ hiện lại khi tải lại trang)
  const [rejectedSlug, setRejectedSlug] = useState<string | null>(null);
  const venues = useMemo(
    () => (venuesQuery.data?.data ?? []).filter((v) => v.slug !== rejectedSlug),
    [venuesQuery.data, rejectedSlug],
  );
  const pick = venuesQuery.data ? pickVenue(venues, param) : null;
  const venue = pick?.venue ?? null;
  const slug = venue?.slug ?? null;

  const notifiedParam = useRef<string | null>(null);
  useEffect(() => {
    if (!pick?.denied || !venue) return;
    // ?venue không thuộc cụm được gán (hoặc cụm ngừng không đơn – Q-QA-01): về cụm mặc định + báo
    if (notifiedParam.current !== paramKey) {
      notifiedParam.current = paramKey;
      toast.error(VENUE_NOT_ASSIGNED_MESSAGE);
    }
    router.replace(staffHref(venue.slug), { scroll: false });
  }, [pick?.denied, venue, paramKey, router]);

  /** Callback cho `useStaffSchedule`: lịch trả 404 VENUE_NOT_FOUND → báo, bỏ cụm, tải lại danh sách. */
  const onVenueNotFound = (rejected: string) => {
    // ?venue hiện tại sẽ thành "không thuộc danh sách": đã báo ở đây, effect bên trên không báo lại
    notifiedParam.current = paramKey;
    toast.error(VENUE_NOT_ASSIGNED_MESSAGE);
    setRejectedSlug(rejected);
    void queryClient.invalidateQueries({ queryKey: STAFF_VENUES_KEY });
  };

  /** Lỗi lịch là 404 của cụm đang chọn: vẫn coi là đang tải (danh sách cụm sắp đổi). */
  const isRejected = (scheduleError: unknown) => slug !== null && isVenueNotFound(scheduleError);

  const changeVenue = (next: string) => {
    router.replace(staffHref(next), { scroll: false });
  };

  return { venuesQuery, venues, venue, slug, onVenueNotFound, isRejected, changeVenue };
}
