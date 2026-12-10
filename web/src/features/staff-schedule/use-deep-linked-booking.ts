"use client";

import { useEffect, useRef } from "react";
import { toast } from "@/lib/toast";
import type { StaffSchedule } from "./types";

// `/staff?venue=<slug>&bookingId=123` (đích Enter của Tìm nhanh, ux-power FE-11): khi lịch hôm nay của
// cụm đã tải xong thì cuộn tới đơn và mở bảng chi tiết, rồi bỏ `bookingId` khỏi URL (đóng bảng hay tải lại
// trang không mở lại). Đơn không có trong lịch (đã huỷ, không phải hôm nay, sai mã) → báo, không mở gì.

export const BOOKING_NOT_IN_SCHEDULE_MESSAGE =
  "Không thấy đơn này trong lịch hôm nay của cụm đang chọn";

/** Mã đơn hợp lệ ("123"), hoặc null. */
export const parseBookingParam = (value: string | null): number | null => {
  if (value === null || !/^\d{1,10}$/.test(value)) return null;
  const id = Number(value);
  return id > 0 && id <= 2_147_483_647 ? id : null;
};

export const hasBooking = (schedule: StaffSchedule, id: number): boolean =>
  schedule.courts.some((court) => court.bookings.some((booking) => booking.id === id));

type Options = {
  /** Giá trị `?bookingId` thô trên URL, null nếu không có. */
  param: string | null;
  slug: string | null;
  schedule: StaffSchedule | undefined;
  /** Đang tải (kể cả làm mới nền): chờ xong mới kết luận "không có đơn". */
  isFetching: boolean;
  open: (id: number) => void;
  /** Bỏ `bookingId` khỏi URL (giữ `venue`). */
  clearParam: () => void;
};

export function useDeepLinkedBooking({
  param,
  slug,
  schedule,
  isFetching,
  open,
  clearParam,
}: Options): void {
  const handled = useRef<string | null>(null);
  const latest = useRef({ open, clearParam });
  useEffect(() => {
    latest.current = { open, clearParam };
  });

  useEffect(() => {
    if (param === null) {
      handled.current = null;
      return;
    }
    if (handled.current === param || !slug || !schedule || isFetching) return;
    handled.current = param;
    const id = parseBookingParam(param);
    if (id !== null && hasBooking(schedule, id)) {
      latest.current.open(id);
      requestAnimationFrame(() => {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
        document
          .querySelector<HTMLElement>(`[data-booking-id="${id}"]`)
          ?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      });
    } else {
      toast.error(BOOKING_NOT_IN_SCHEDULE_MESSAGE);
    }
    latest.current.clearParam();
  }, [param, slug, schedule, isFetching]);
}
