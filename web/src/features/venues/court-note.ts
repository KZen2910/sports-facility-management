import type { CourtItem } from "./types";

// Chú thích cho sân con đang bật nhưng chưa nhận đơn vì môn hoặc cụm đang ngừng (Q-QA-06, BR-08).

export const COURT_NOTES = {
  sportInactive: "Môn đang ngừng – sân chưa nhận đơn",
  venueInactive: "Cụm sân đang ngừng – sân chưa nhận đơn",
} as const;

/** null khi không cần chú thích (sân nhận đơn, hoặc chính sân con đang ngừng). */
export function courtNote(
  court: Pick<CourtItem, "isActive" | "bookable" | "venueActive"> & {
    sport: Pick<CourtItem["sport"], "isActive">;
  },
): string | null {
  if (!court.isActive || court.bookable) return null;
  if (!court.sport.isActive) return COURT_NOTES.sportInactive;
  if (!court.venueActive) return COURT_NOTES.venueInactive;
  return null;
}

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

/** Sắp sân con theo tên tự nhiên: "Sân 2" trước "Sân 10" (design 2.4). */
export const sortCourts = <T extends { name: string; id: number }>(courts: readonly T[]): T[] =>
  [...courts].sort((a, b) => collator.compare(a.name, b.name) || a.id - b.id);
