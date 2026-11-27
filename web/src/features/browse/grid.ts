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

/** Chữ trạng thái hiện trên ô (ui-design.md "Bốn trạng thái ô giờ"). */
export const CELL_LABEL: Record<CellStatus, string> = {
  AVAILABLE: "Trống",
  BOOKED: "Đã đặt",
  UNAVAILABLE: "Nghỉ",
  PAST: "Đã qua",
};

/** Mô tả thêm cho trình đọc màn hình khi chữ trên ô quá ngắn (Q-QA-01: "Nghỉ" → "không nhận đặt"). */
const SR_DETAIL: Partial<Record<CellStatus, string>> = { UNAVAILABLE: "không nhận đặt" };

/**
 * Phần chữ ẩn (sr-only) nối sau chữ hiển thị của ô (AC-04.1, TC-164). Tên đọc phải bắt đầu bằng chữ
 * hiển thị (WCAG 2.5.3 Label in Name), nên không dùng aria-label mà nối thêm: ", [mô tả], Sân 1" và
 * ", 18:00" khi ô không ghi giờ (bảng desktop, giờ ở hàng tiêu đề).
 */
export const cellSrSuffix = (courtName: string, cell: Cell, showsTime: boolean): string =>
  [SR_DETAIL[cell.status], courtName, showsTime ? undefined : cell.start]
    .filter((part): part is string => Boolean(part))
    .map((part) => `, ${part}`)
    .join("");

/** Tên đọc đầy đủ của ô: mobile "18:00 Trống, Sân 1"; desktop "Trống, Sân 1, 18:00" (TC-164). */
export const cellAccessibleName = (courtName: string, cell: Cell, showsTime: boolean): string =>
  `${showsTime ? `${cell.start} ` : ""}${CELL_LABEL[cell.status]}${cellSrSuffix(courtName, cell, showsTime)}`;

/** Link ô Trống tới trang đặt sân (AC-04.5, BR-13): ngày yyyy-MM-dd, giờ HH:mm nguyên văn. */
export const bookingHref = (courtId: number, date: string, start: string): string =>
  `/booking/new?courtId=${courtId}&date=${date}&start=${start}`;

/** Không còn ô Trống nào trong ngày (AC-04.7). */
export const hasNoAvailable = (courts: ReadonlyArray<{ cells: readonly Cell[] }>): boolean =>
  courts.every((court) => court.cells.every((cell) => cell.status !== "AVAILABLE"));
