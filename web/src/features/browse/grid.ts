import type { Cell, CellStatus } from "./types";

// Hàm thuần của lưới giờ (design venue-browse 4.4).

/**
 * Đích tự cuộn bảng desktop khi xem hôm nay (Q-QA-04): cột của ô đầu tiên không phải PAST (hàng
 * tiêu đề giờ, chung mọi sân). Không ô nào PAST (trước giờ mở cửa) hoặc ô đầu chưa qua → "start";
 * mọi ô PAST (sau giờ đóng cửa) → "end".
 */
export function autoScrollTarget(cells: readonly Pick<Cell, "status">[]):
  | "start"
  | "end"
  | {
      index: number;
    } {
  const index = cells.findIndex((cell) => cell.status !== "PAST");
  if (index === -1) return cells.length === 0 ? "start" : "end";
  if (index === 0) return "start";
  return { index };
}

const ARIA_STATUS: Record<CellStatus, string> = {
  AVAILABLE: "còn trống",
  BOOKED: "đã có người đặt",
  UNAVAILABLE: "không nhận đặt",
  PAST: "đã qua",
};

/** "Sân 1, 18:00, còn trống" (TC-164). */
export const cellAriaLabel = (courtName: string, cell: Cell): string =>
  `${courtName}, ${cell.start}, ${ARIA_STATUS[cell.status]}`;

/** Link ô Trống tới trang đặt sân (AC-04.5, BR-13): ngày yyyy-MM-dd, giờ HH:mm nguyên văn. */
export const bookingHref = (courtId: number, date: string, start: string): string =>
  `/booking/new?courtId=${courtId}&date=${date}&start=${start}`;

/** Không còn ô Trống nào trong ngày (AC-04.7). */
export const hasNoAvailable = (courts: ReadonlyArray<{ cells: readonly Cell[] }>): boolean =>
  courts.every((court) => court.cells.every((cell) => cell.status !== "AVAILABLE"));
