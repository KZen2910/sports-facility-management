"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useAvailability } from "@/features/browse/api";
import { addDays } from "@/features/browse/dates";
import type { Availability } from "@/features/browse/types";
import { MAX_DAYS_AHEAD } from "./constants";
import {
  durationOptions,
  fitDuration,
  startOptions,
  type DurationOption,
  type StartOption,
} from "./options";
import { bookingSearch } from "./search-params";
import { useLostSelection } from "./use-lost-selection";
import type { BookingContext, BookingSelection } from "./types";

// Lựa chọn trên form đặt sân (sân, ngày, giờ, thời lượng) – design booking 4.1. Tách khỏi
// BookingForm (review Nên sửa 4): giữ state, chuẩn hoá theo lưới giờ vừa tải và ghi lên URL bằng
// history.replaceState (không router.replace: trang force-dynamic sẽ render lại trên server và gọi
// /api/auth/me mỗi lần bấm). Lưới giờ được tải bên trong hook vì ngày cần tải lấy từ chính lựa chọn.

type Court = BookingContext["courts"][number];

export type DerivedSelection = {
  /** Sân còn nhận đặt theo lưới (sân tạm ngừng bị ẩn, COURT_UNAVAILABLE). */
  courts: Court[];
  court: Court | null;
  /** Ô giờ bắt đầu theo lưới đã chắc chắn của ngày đang chọn. */
  options: StartOption[];
  /** Ô hiển thị: khi đổi ngày, hiện mờ lưới cũ tới khi có lưới mới để bố cục không nhảy. */
  shownOptions: StartOption[];
  /** Giờ bắt đầu hợp lệ (null: chưa chọn, lưới chưa tải xong hoặc giờ không còn chọn được). */
  start: string | null;
  durOptions: DurationOption[];
  duration: number;
};

/**
 * Hàm thuần: từ lựa chọn thô + lưới → giá trị hiển thị đã chuẩn hoá. `grid` là lưới chắc chắn của
 * ngày đang chọn (không phải placeholder), `placeholder` là lưới cũ đang hiện mờ.
 */
export function deriveSelection(
  sel: BookingSelection,
  contextCourts: readonly Court[],
  grid: Availability | null,
  placeholder: Availability | undefined,
  /** Đang gửi đơn / chờ "Thử lại": không bỏ giờ, không hạ thời lượng (realtime-slots 4.3). */
  hold = false,
): DerivedSelection {
  const courts = grid
    ? contextCourts.filter((c) => grid.courts.some((g) => g.id === c.id))
    : [...contextCourts];
  const court = courts.find((c) => c.id === sel.courtId) ?? null;
  const cells = (grid && court && grid.courts.find((g) => g.id === court.id)?.cells) || [];
  const options = startOptions(cells);
  const shownOptions =
    grid === null && court && placeholder
      ? startOptions(placeholder.courts.find((g) => g.id === court.id)?.cells ?? [])
      : options;
  const startValid =
    grid !== null &&
    sel.start !== null &&
    (hold || options.some((o) => o.start === sel.start && o.selectable));
  const start = startValid ? sel.start : null;
  const durOptions = durationOptions(cells, start);
  const duration = start !== null && !hold ? fitDuration(durOptions, sel.duration) : sel.duration;
  return { courts, court, options, shownOptions, start, durOptions, duration };
}

export function useBookingSelection(
  initial: BookingSelection,
  context: BookingContext,
  today: string,
  /** Đang gửi đơn hoặc chờ "Thử lại": giữ nguyên giờ đã chọn dù lưới đổi (AC-02.4, AC-02.5). */
  hold = false,
) {
  const pathname = usePathname();
  const [sel, setSel] = useState<BookingSelection>(initial);

  const dates = useMemo(
    () => Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)),
    [today],
  );
  // Ngày ngoài 14 ngày (URL cũ, tab mở qua nửa đêm) → hôm nay
  const date = dates.includes(sel.date) ? sel.date : today;

  // Lưới giờ: dùng lại query của trang cụm sân
  const availability = useAvailability(context.venue.slug, date);
  const grid = availability.data && !availability.isPlaceholderData ? availability.data : null;
  const derived = deriveSelection(sel, context.courts, grid, availability.data, hold);
  const { start, duration } = derived;

  // Giờ mất do lưới đổi (không do khách đổi): bỏ giờ, giữ thời lượng, báo
  const { lost, lostNow, clearLost } = useLostSelection({
    grid,
    sel,
    date,
    start,
    duration,
    hold,
  });

  // Mất giờ vì lưới đổi: bỏ giờ nhưng GIỮ thời lượng (không hạ xuống như khi khách tự đổi).
  // Còn lại: chuẩn hoá theo lưới vừa tải (design 4.1): giờ không chọn được → bỏ; thời lượng không hợp với
  // giờ → hạ về mức lớn nhất còn hợp lệ; ngày ngoài 14 ngày → hôm nay. Điều chỉnh state ngay trong
  // render (mẫu "điều chỉnh state theo dữ liệu mới" của React), không lặp vì lần sau đã khớp.
  if (lostNow) {
    setSel({ ...sel, date, start: null });
  } else if (
    grid !== null &&
    (sel.start !== start || sel.duration !== duration || sel.date !== date)
  ) {
    setSel({ ...sel, date, start, duration });
  }

  // Ghi lựa chọn lên URL (giữ tham số khác)
  useEffect(() => {
    const { search, hash } = window.location;
    const next = bookingSearch(search, sel);
    if (next !== search) window.history.replaceState(null, "", `${pathname}${next}${hash}`);
  }, [sel, pathname]);

  return {
    /** Lựa chọn thô (trước chuẩn hoá) – dùng để biết khách đã chọn giờ khi lưới còn đang tải. */
    sel,
    setSel,
    dates,
    date,
    availability,
    gridReady: grid !== null,
    /** Giờ vừa mất do lưới đổi; null khi không có / khách đã đổi lựa chọn. */
    lost,
    clearLost,
    ...derived,
  };
}
