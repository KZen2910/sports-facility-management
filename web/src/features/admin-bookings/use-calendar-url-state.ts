"use client";

import { useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { applyPendingToCalendar } from "@/features/booking-status/pending";
import { usePendingStatus } from "@/features/booking-status/use-pending-status";
import { addDays, vnDateOf } from "@/features/browse/dates";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { useVenueList } from "@/features/venues/api";
import { isAdminDate } from "@/lib/validation/admin-bookings";
import { adminCalendarKey, useAdminCalendar } from "./api";
import { calendarHref, pickDay, pickVenueId, weekStartOf } from "./calendar";
import { VENUE_NOT_FOUND_MESSAGE, isForbidden, isVenueNotFound } from "./errors";
import { readBookingId } from "./search-params";
import type { AdminCalendarResponse } from "./types";

// Trạng thái của /admin/calendar nằm trên URL (design 4.2): cụm + tuần (+ ngày trên điện thoại, đơn
// đang mở). Cụm: `?venueId` đúng dạng → dùng (kể cả cụm ngừng), thiếu / sai → cụm đầu A→Z (replace,
// Q12); API 404 → toast + về cụm mặc định (không còn cụm nào khác → trang báo lỗi). Tuần: `?week`
// hợp lệ → Thứ Hai của tuần đó; thiếu / sai → API tự lấy tuần này theo giờ máy chủ rồi ghi weekStart
// lên URL. "Tuần này" và cột hôm nay theo serverTime (useServerNow), không theo đồng hồ máy.
//
// Đổi cụm / tuần ghi URL bằng history.pushState, mở / đóng chi tiết và đổi ngày bằng replaceState
// (Next đồng bộ useSearchParams, server không render lại trang force-dynamic).
//
// Danh sách cụm lấy tối đa 50 cụm đang hoạt động (pageSize tối đa của GET /api/admin/venues, TL-3):
// đủ cho bản 1; cụm thứ 51 trở đi vẫn xem được qua `?venueId=` (ô chọn thêm mục riêng cho nó).

const VENUE_PAGE_SIZE = 50;

const pushUrl = (href: string) => window.history.pushState(null, "", href);
const replaceUrl = (href: string) => window.history.replaceState(null, "", href);

const first = (values: string[]): string | null => (values.length === 1 ? values[0] : null);

export function useCalendarUrlState({ wide }: { wide: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();

  const venueParam = first(searchParams.getAll("venueId"));
  const weekParam = first(searchParams.getAll("week"));
  const dayParam = first(searchParams.getAll("day"));
  const bookingParam = readBookingId(searchParams);

  // --- Cụm ---
  const venuesQuery = useVenueList({ q: "", status: "active", page: 1, pageSize: VENUE_PAGE_SIZE });
  const venueList = venuesQuery.data?.data;
  const venues = venueList ?? [];
  const venueId = venuesQuery.data ? pickVenueId(venues, venueParam) : null;

  // --- Tuần, ngày ---
  const week = weekParam && isAdminDate(weekParam) ? weekStartOf(weekParam) : null;
  const calQuery = useAdminCalendar(venueId, week);
  // Lớp phủ lạc quan: đơn đang huỷ ẩn khỏi lưới ngay, lỗi thì hiện lại (design ux-power 4.1)
  const pending = usePendingStatus();
  const rawCalendar = calQuery.data?.data;
  const calendar = useMemo(
    () => (rawCalendar ? applyPendingToCalendar(rawCalendar, pending) : undefined),
    [rawCalendar, pending],
  );
  const serverNow = useServerNow(calQuery.data?.meta.serverTime, calQuery.dataUpdatedAt);
  const today = serverNow !== null ? vnDateOf(new Date(serverNow)) : null;
  const weekStart = calendar?.weekStart ?? week;
  const day = weekStart ? pickDay(weekStart, dayParam, today) : null;

  // --- Lỗi phiên / quyền ---
  const calError = calQuery.isError ? calQuery.error : null;
  const venuesError = venuesQuery.isError ? venuesQuery.error : null;
  const authRedirect = useAuthRedirect(calError ?? venuesError);
  const forbidden = isForbidden(calError) || isForbidden(venuesError);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  // URL luôn ghi cụm + tuần đang xem (replace, không thêm lịch sử): cụm mặc định, tuần này do API
  // tính, `week` giữa tuần → Thứ Hai. Lịch "tuần này" chép sang key của tuần cụ thể để không tải lại.
  useEffect(() => {
    if (venueId === null) return;
    const resolvedWeek = calendar?.weekStart ?? week;
    if (calendar && week === null) {
      queryClient.setQueryData<AdminCalendarResponse>(
        adminCalendarKey(venueId, calendar.weekStart),
        calQuery.data,
      );
    }
    if (venueParam === String(venueId) && (resolvedWeek === null || weekParam === resolvedWeek)) {
      return;
    }
    replaceUrl(
      calendarHref({ venueId, week: resolvedWeek, day: dayParam, bookingId: bookingParam }),
    );
  }, [
    venueId,
    venueParam,
    week,
    weekParam,
    dayParam,
    bookingParam,
    calendar,
    calQuery.data,
    queryClient,
  ]);

  // Cụm trên URL không tồn tại (404) → toast + về cụm đầu danh sách. Không có cụm nào khác để về
  // (cụm đầu chính là cụm vừa 404) → `venueMissing` mà không `switchingVenue`: trang báo lỗi thay vì
  // hiện skeleton mãi.
  const notFoundFor = useRef<number | null>(null);
  const venueMissing = isVenueNotFound(calError);
  const fallbackVenueId = venueList?.[0]?.id;
  const switchingVenue =
    venueMissing && fallbackVenueId !== undefined && fallbackVenueId !== venueId;
  useEffect(() => {
    if (!venueMissing || venueId === null || notFoundFor.current === venueId) return;
    notFoundFor.current = venueId;
    toast.error(VENUE_NOT_FOUND_MESSAGE);
    if (switchingVenue && fallbackVenueId !== undefined) {
      replaceUrl(calendarHref({ venueId: fallbackVenueId, week }));
    }
  }, [venueMissing, venueId, switchingVenue, fallbackVenueId, week]);

  const goWeek = (target: string | null) => pushUrl(calendarHref({ venueId, week: target }));

  const nav = {
    selectVenue: (id: number) => pushUrl(calendarHref({ venueId: id, week: weekStart })),
    prevWeek: () => weekStart && goWeek(addDays(weekStart, -7)),
    nextWeek: () => weekStart && goWeek(addDays(weekStart, 7)),
    thisWeek: () => goWeek(today ? weekStartOf(today) : null),
    selectDay: (next: string) => replaceUrl(calendarHref({ venueId, week: weekStart, day: next })),
    openBooking: (id: number) =>
      replaceUrl(calendarHref({ venueId, week: weekStart, day: wide ? null : day, bookingId: id })),
    closeBooking: () =>
      replaceUrl(calendarHref({ venueId, week: weekStart, day: wide ? null : dayParam })),
  };

  return {
    venuesQuery,
    venues,
    venueId,
    calQuery,
    calendar,
    /** Key của lịch đang hiển thị (cập nhật lạc quan khi kéo thả). */
    calendarKey: adminCalendarKey(venueId ?? 0, week),
    serverNow,
    today,
    weekStart,
    day,
    bookingParam,
    /** Đang chuyển trang đăng nhập / chờ AreaGate: chỉ hiện skeleton. */
    blocked: authRedirect || forbidden,
    /** Cụm 404 và đang chuyển sang cụm mặc định: giữ skeleton tới khi lịch cụm mới về. */
    switchingVenue,
    nav,
  };
}
