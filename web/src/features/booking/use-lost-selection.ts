"use client";

import { useState } from "react";
import type { Availability } from "@/features/browse/types";
import { detectLostSelection, type LostSelection } from "./detect-lost-selection";
import type { BookingSelection } from "./types";

// Theo dõi "giờ đang chọn bị mất vì LƯỚI đổi" (design realtime-slots 4.3). Tách khỏi useBookingSelection.
//
// Cần phân biệt hai nguyên nhân làm lưới và lựa chọn lệch nhau: lưới đổi (người khác đặt) hay khách tự
// đổi lựa chọn. Chỉ nguyên nhân thứ nhất mới báo. Cách phân biệt: nhớ lưới và lựa chọn của LẦN TRƯỚC
// (`Tracker`); lưới mới tới mà lựa chọn vẫn y như lúc nhớ → lưới đổi; lựa chọn đã khác → khách đổi.
//
// Cập nhật `Tracker` ngay trong render (mẫu "điều chỉnh state theo dữ liệu mới" của React) bằng MỘT
// lần setState từ hàm thuần `advanceTracker`, không dùng effect: effect chạy sau khi đã vẽ một khung với
// giờ cũ (nháy), và lần render ngay sau đó mới thấy kết quả.

export type Tracker = {
  /** Lưới ngay trước (cùng ngày) hoặc null khi chưa có lưới nào (lần nạp đầu). */
  grid: Availability | null;
  /** Khoá lựa chọn tại lần trước, xem `selectionKey`. */
  key: string;
  /** Giờ vừa mất, giữ tới khi khách đổi lựa chọn. */
  lost: LostSelection | null;
};

export const EMPTY_TRACKER: Tracker = { grid: null, key: "", lost: null };

const selectionKey = (
  courtId: number | null,
  date: string,
  start: string | null,
  minutes: number,
) => `${courtId}|${date}|${start}|${minutes}`;

type Input = {
  /** Lưới chắc chắn của ngày đang chọn; null khi đang hiện lưới cũ chờ ngày mới. */
  grid: Availability | null;
  /** Lựa chọn thô (trước chuẩn hoá). */
  sel: BookingSelection;
  /** Ngày hiệu lực (đã đưa về trong 14 ngày). */
  date: string;
  /** Giờ và thời lượng sau chuẩn hoá theo lưới. */
  start: string | null;
  duration: number;
  hold: boolean;
};

/** Hàm thuần: tracker mới (cùng tham chiếu nếu không đổi) + giờ vừa mất ở lưới này (nếu có). */
export function advanceTracker(
  tracker: Tracker,
  { grid, sel, date, start, duration, hold }: Input,
): { tracker: Tracker; lostNow: LostSelection | null } {
  if (grid === null) return { tracker, lostNow: null };
  const rawKey = selectionKey(sel.courtId, sel.date, sel.start, sel.duration);

  if (grid === tracker.grid) {
    // Lưới chưa đổi mà lựa chọn đổi: khách thao tác, từ giờ so lưới mới với lựa chọn này
    return {
      tracker: rawKey === tracker.key ? tracker : { ...tracker, key: rawKey },
      lostNow: null,
    };
  }

  const rawSel = { courtId: sel.courtId, date, start: sel.start, duration: sel.duration };
  let lostNow: LostSelection | null = null;
  if (tracker.grid === null) lostNow = detectLostSelection(null, grid, rawSel, hold);
  else if (tracker.key === rawKey) lostNow = detectLostSelection(tracker.grid, grid, rawSel, hold);

  // Lưu khoá của lựa chọn SAU khi xử lý: mất giờ thì start = null, ngược lại là giá trị đã chuẩn hoá
  const nextKey = selectionKey(sel.courtId, date, lostNow ? null : start, duration);
  return { tracker: { grid, key: nextKey, lost: lostNow ?? tracker.lost }, lostNow };
}

export function useLostSelection(input: Input) {
  const [tracker, setTracker] = useState<Tracker>(EMPTY_TRACKER);
  const next = advanceTracker(tracker, input);
  if (next.tracker !== tracker) setTracker(next.tracker);
  return {
    lost: tracker.lost,
    /** Giờ vừa mất ở LẦN RENDER NÀY: nơi gọi bỏ giờ bắt đầu khỏi lựa chọn (giữ thời lượng). */
    lostNow: next.lostNow,
    clearLost: () => setTracker((t) => (t.lost === null ? t : { ...t, lost: null })),
  };
}
