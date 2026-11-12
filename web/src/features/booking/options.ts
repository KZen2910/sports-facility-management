import type { Cell, CellStatus } from "@/features/browse/types";
import { minutesToHhmm } from "@/lib/format";
import { DURATIONS, MIN_DURATION_MINUTES, SLOT_MINUTES } from "./constants";
import type { InstantRange } from "./types";

// Hàm thuần của trang đặt sân (design booking 4.2). Lưới chỉ là gợi ý: máy chủ kiểm lại mọi thứ
// dưới khoá (BR-06).

export type StartReason = "PAST" | "BOOKED" | "UNAVAILABLE" | "TOO_SHORT";

export type StartOption = { start: string; selectable: boolean; reason?: StartReason };

export type SlotView =
  "available" | "selected" | "in-range" | "booked" | "past" | "unavailable" | "too-short";

export type DurationOption = { minutes: number; selectable: boolean };

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const REASON_OF: Record<Exclude<CellStatus, "AVAILABLE">, StartReason> = {
  PAST: "PAST",
  BOOKED: "BOOKED",
  UNAVAILABLE: "UNAVAILABLE",
};

const byStart = (cells: readonly Cell[]) => new Map(cells.map((c) => [c.start, c.status]));

/** Mọi ô 30 phút trong [start, start + minutes) có trong lưới và Trống. */
function freeFor(statuses: Map<string, CellStatus>, start: string, minutes: number): boolean {
  const begin = toMinutes(start);
  for (let t = begin; t < begin + minutes; t += SLOT_MINUTES) {
    // Ô bắt đầu ≥ 24:00 không bao giờ có trong lưới (chạm giờ đóng cửa / qua nửa đêm)
    if (t >= 24 * 60 || statuses.get(minutesToHhmm(t)) !== "AVAILABLE") return false;
  }
  return true;
}

/**
 * Ô giờ bắt đầu [Q-QA-07]: chọn được khi ô đó và ô 30 phút sau đều Trống (đủ 60 phút, AC-02.2,
 * AC-02.3). Không chọn được: ô tự không Trống → lý do của chính ô; ô Trống nhưng không đủ 60 phút
 * liền nhau (ô sau Đã đặt / Nghỉ / Đã qua, hoặc chạm giờ đóng cửa) → TOO_SHORT.
 */
export function startOptions(cells: readonly Cell[]): StartOption[] {
  const statuses = byStart(cells);
  return cells.map((cell) => {
    if (cell.status !== "AVAILABLE") {
      return { start: cell.start, selectable: false, reason: REASON_OF[cell.status] };
    }
    return freeFor(statuses, cell.start, MIN_DURATION_MINUTES)
      ? { start: cell.start, selectable: true }
      : { start: cell.start, selectable: false, reason: "TOO_SHORT" };
  });
}

/** Thời lượng 60…240: chọn được khi mọi ô trong [start, start + minutes) có trong lưới và Trống. */
export function durationOptions(cells: readonly Cell[], start: string | null): DurationOption[] {
  const statuses = byStart(cells);
  return DURATIONS.map((minutes) => ({
    minutes,
    selectable: start !== null && statuses.has(start) && freeFor(statuses, start, minutes),
  }));
}

/**
 * Thời lượng hợp lệ lớn nhất ≤ `wanted` (design 4.1: đổi giờ mà thời lượng cũ không còn hợp lệ →
 * hạ xuống). Không có lựa chọn nào → 60.
 */
export function fitDuration(options: readonly DurationOption[], wanted: number): number {
  let best = MIN_DURATION_MINUTES;
  for (const option of options) {
    if (option.selectable && option.minutes <= wanted) best = option.minutes;
  }
  return best;
}

const VIEW_OF: Record<StartReason, SlotView> = {
  PAST: "past",
  BOOKED: "booked",
  UNAVAILABLE: "unavailable",
  TOO_SHORT: "too-short",
};

/**
 * Trạng thái hiển thị của một ô [UI-1]: ô = giờ bắt đầu → "selected"; ô nằm trong
 * (start, start + minutes) → "in-range" (ưu tiên hơn trạng thái gốc); còn lại theo lưới.
 */
export function slotView(
  option: StartOption,
  selection: { start: string; minutes: number } | null,
): SlotView {
  if (selection) {
    if (option.start === selection.start) return "selected";
    const t = toMinutes(option.start);
    const begin = toMinutes(selection.start);
    if (t > begin && t < begin + selection.minutes) return "in-range";
  }
  if (option.selectable) return "available";
  return VIEW_OF[option.reason ?? "UNAVAILABLE"];
}

const MINUTE_MS = 60_000;

/**
 * Ngày + giờ VN → ISO UTC: ("2026-11-13", "18:00", 60) → 11:00Z – 12:00Z. Dựng từ "+07:00" cố định,
 * không phụ thuộc múi giờ máy (TC-123). endAt = startAt + số phút (00:00 ngày sau, không "24:00").
 */
export function toInstantRange(date: string, start: string, minutes: number): InstantRange {
  const startMs = new Date(`${date}T${start}:00+07:00`).getTime();
  return {
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(startMs + minutes * MINUTE_MS).toISOString(),
  };
}
