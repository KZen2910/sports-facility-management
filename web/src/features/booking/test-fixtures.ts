import type { RecurringPreview, RecurringView, SessionAvailability } from "./types";

// Dữ liệu mẫu cho test đặt định kỳ: chuỗi Thứ Ba 18:00 – 19:30 từ 17/11/2026 (requirements mục 1).

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_START = Date.parse("2026-11-17T11:00:00.000Z");
const DURATION_MS = 90 * 60 * 1000;

const isoAt = (index: number, offset = 0) =>
  new Date(FIRST_START + (index - 1) * 7 * DAY_MS + offset).toISOString();

export const sessionStart = (index: number) => isoAt(index);
export const sessionEnd = (index: number) => isoAt(index, DURATION_MS);

/** `availability`: buổi (1..weeks) không trống. */
export function makePreview(
  weeks = 8,
  availability: Record<number, SessionAvailability> = {},
): RecurringPreview {
  const sessions = Array.from({ length: weeks }, (_, i) => ({
    index: i + 1,
    date: sessionStart(i + 1).slice(0, 10),
    startAt: sessionStart(i + 1),
    endAt: sessionEnd(i + 1),
    price: "450000",
    availability: availability[i + 1] ?? ("AVAILABLE" as const),
  }));
  const conflictDates = sessions.filter((s) => s.availability !== "AVAILABLE").map((s) => s.date);
  return {
    courtId: 5,
    weeks,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    startDate: sessions[0].date,
    endDate: sessions[weeks - 1].date,
    durationMinutes: 90,
    pricePerSession: "450000",
    totalPrice: String(450000 * weeks),
    breakdown: [{ start: "18:00", end: "19:30", pricePerHour: "300000", amount: "450000" }],
    sessions,
    conflictCount: conflictDates.length,
    conflictDates,
  };
}

export function makeRecurringView(weeks = 8): RecurringView {
  return {
    id: 12,
    dayOfWeek: 2,
    startTime: "18:00",
    endTime: "19:30",
    startDate: "2026-11-17",
    endDate: sessionStart(weeks).slice(0, 10),
    weeks,
    status: "ACTIVE",
    totalPrice: String(450000 * weeks),
    court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
    venue: { id: 1, slug: "sao-mai", name: "CLB Pickleball Sao Mai", address: "x", isActive: true },
    sessions: Array.from({ length: weeks }, (_, i) => ({
      id: 301 + i,
      index: i + 1,
      startAt: sessionStart(i + 1),
      endAt: sessionEnd(i + 1),
      totalPrice: "450000",
      status: "CONFIRMED" as const,
      cancelledAt: null,
      cancellable: true,
      cancelDeadline: isoAt(i + 1, -DAY_MS),
    })),
    cancellableCount: weeks,
  };
}
