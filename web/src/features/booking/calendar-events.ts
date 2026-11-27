import { formatBookingCode, formatRecurrence } from "@/lib/format";
import { ICS_UID_DOMAIN, type IcsEvent } from "./ics";
import type { Booking, RecurringView } from "./types";

// Dữ liệu đơn / chuỗi → sự kiện lịch (ui-polish đợt 3, mục 7). Hàm thuần, có test.

const uidOf = (bookingId: number) =>
  `booking-${String(bookingId).padStart(6, "0")}@${ICS_UID_DOMAIN}`;

const summaryOf = (courtName: string, venueName: string) => `Đặt sân: ${courtName} – ${venueName}`;

const locationOf = (courtName: string, venueName: string, address: string) =>
  `${courtName} – ${venueName}, ${address}`;

export function bookingIcsEvent(booking: Booking): IcsEvent {
  const { court, venue } = booking;
  return {
    uid: uidOf(booking.id),
    startAt: booking.startAt,
    endAt: booking.endAt,
    summary: summaryOf(court.name, venue.name),
    location: locationOf(court.name, venue.name, venue.address),
    description: `Mã đơn ${formatBookingCode(booking.id)}. Thanh toán tại sân.`,
  };
}

/** Mỗi buổi chưa huỷ là một sự kiện, UID theo mã của buổi (đơn con). */
export function recurringIcsEvents(recurring: RecurringView): IcsEvent[] {
  const { court, venue } = recurring;
  const schedule = formatRecurrence(recurring.dayOfWeek, recurring.startTime, recurring.endTime);
  return recurring.sessions
    .filter((session) => session.status !== "CANCELLED")
    .map((session) => ({
      uid: uidOf(session.id),
      startAt: session.startAt,
      endAt: session.endAt,
      summary: summaryOf(court.name, venue.name),
      location: locationOf(court.name, venue.name, venue.address),
      description: `Buổi ${session.index}/${recurring.weeks}, ${schedule}. Mã đơn ${formatBookingCode(session.id)}. Thanh toán tại sân.`,
    }));
}
