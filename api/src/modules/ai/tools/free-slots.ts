import { SLOT_MINUTES } from "../../browse/browse.calc";
import { hhmmToMinutes } from "../../../utils/time";

// Tính khoảng trống từ các ô 30 phút của getAvailability (trạng thái AVAILABLE là còn trống, đã loại
// ô quá khứ, ô đã có đơn chưa huỷ, ô chưa có giá, ADR-0001).

type CellLike = { start: string; status: string };

const availableMinutes = (cells: readonly CellLike[]): Set<number> =>
  new Set(cells.filter((c) => c.status === "AVAILABLE").map((c) => hhmmToMinutes(c.start)));

// Các phút bắt đầu (tăng dần) mà trọn `durationMinutes` phút kế tiếp đều còn trống
export const freeStarts = (cells: readonly CellLike[], durationMinutes: number): number[] => {
  const free = availableMinutes(cells);
  const steps = Math.max(1, Math.round(durationMinutes / SLOT_MINUTES));
  const starts: number[] = [];
  for (const m of [...free].sort((a, b) => a - b)) {
    let fits = true;
    for (let k = 1; k < steps; k++) {
      if (!free.has(m + k * SLOT_MINUTES)) {
        fits = false;
        break;
      }
    }
    if (fits) starts.push(m);
  }
  return starts;
};

// Các khoảng trống liền nhau tối đa: [start, end) theo phút trong ngày
export const freeWindows = (cells: readonly CellLike[]): Array<{ start: number; end: number }> => {
  const sorted = [...availableMinutes(cells)].sort((a, b) => a - b);
  const windows: Array<{ start: number; end: number }> = [];
  for (const m of sorted) {
    const last = windows[windows.length - 1];
    if (last && last.end === m) last.end = m + SLOT_MINUTES;
    else windows.push({ start: m, end: m + SLOT_MINUTES });
  }
  return windows;
};
