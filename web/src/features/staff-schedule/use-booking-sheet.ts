"use client";

import { useState } from "react";
import type { StaffBooking, StaffSchedule } from "./types";

// Bảng chi tiết + hộp check-in của /staff (design 4.3). Bảng gắn với (đơn, cụm, ngày): đổi cụm, sang
// ngày mới (Q-QA-04) hoặc đơn biến mất khỏi lịch (vừa bị huỷ) thì bảng và hộp tự đóng – suy ra từ dữ
// liệu, không cần effect.

export type SelectedBooking = { booking: StaffBooking; courtName: string };

const findBooking = (schedule: StaffSchedule, id: number): SelectedBooking | null => {
  for (const court of schedule.courts) {
    const booking = court.bookings.find((b) => b.id === id);
    if (booking) return { booking, courtName: court.name };
  }
  return null;
};

export function useBookingSheet(schedule: StaffSchedule | undefined, slug: string | null) {
  const date = schedule?.date;
  const [sheet, setSheet] = useState<{ id: number; slug: string; date: string } | null>(null);
  const [dialogFor, setDialogFor] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<SelectedBooking | null>(null);

  const live = schedule && sheet ? findBooking(schedule, sheet.id) : null;
  // Giữ bản cuối khi đơn vừa biến mất để nội dung không trống trong lúc bảng đóng
  if (live && (live.booking !== snapshot?.booking || live.courtName !== snapshot.courtName)) {
    setSnapshot(live);
  }
  const selected = live ?? snapshot;
  const sheetOpen = sheet !== null && sheet.slug === slug && sheet.date === date && live !== null;
  const dialogOpen = sheetOpen && dialogFor === sheet.id;

  const openBooking = (id: number) => {
    if (!slug || !date) return;
    setDialogFor(null);
    setSheet({ id, slug, date });
  };
  /** Mở bảng chi tiết và hộp check-in cùng lúc (nút "Check-in" trong kết quả tìm khách, wave5 4.2). */
  const openCheckIn = (id: number) => {
    if (!slug || !date) return;
    setDialogFor(id);
    setSheet({ id, slug, date });
  };
  const closeSheet = () => {
    setDialogFor(null);
    setSheet(null);
  };
  /** Mở / đóng hộp check-in của đơn đang mở trong bảng. */
  const setDialogOpen = (next: boolean) => setDialogFor(next && sheet ? sheet.id : null);

  return { selected, sheetOpen, dialogOpen, openBooking, openCheckIn, closeSheet, setDialogOpen };
}
