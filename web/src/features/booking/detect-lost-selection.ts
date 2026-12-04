import type { Availability, CellStatus } from "@/features/browse/types";
import { formatRangeFrom, minutesToHhmm } from "@/lib/format";
import { SLOT_MINUTES } from "./constants";

// Giờ đang chọn bị mất do lưới đổi (design realtime-slots 4.3, BR-07). Hàm thuần.
//
// Chỉ xét khi LƯỚI đổi mà lựa chọn của khách KHÔNG đổi (nơi gọi so sánh): khách tự đổi giờ / sân / ngày
// thì vẫn `fitDuration` như cũ. Mất một phần (chọn 90 phút, 30 phút cuối bị đặt) cũng là mất: bỏ giờ bắt
// đầu, giữ thời lượng, KHÔNG tự rút ngắn (Q2). Lần nạp đầu (không có lưới trước, vào từ link) chỉ báo khi
// chính ô bắt đầu đã "Đã đặt" (AC-01.5); các giờ sai khác vẫn được chuẩn hoá im lặng như cũ.

export type LostReason = "BOOKED" | "UNAVAILABLE" | "PAST";

export type LostSelection = {
  courtId: number;
  date: string;
  start: string;
  duration: number;
  reason: LostReason;
};

type Selection = {
  courtId: number | null;
  date: string;
  start: string | null;
  duration: number;
};

const REASON_OF: Record<Exclude<CellStatus, "AVAILABLE">, LostReason> = {
  BOOKED: "BOOKED",
  UNAVAILABLE: "UNAVAILABLE",
  PAST: "PAST",
};

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Trạng thái từng ô 30 phút của khoảng chọn; ô không có trong lưới tính "Nghỉ"; sân biến mất → null. */
function rangeStatuses(
  grid: Availability,
  sel: Omit<LostSelection, "reason">,
): CellStatus[] | null {
  const court = grid.courts.find((c) => c.id === sel.courtId);
  if (!court) return null;
  const byStart = new Map(court.cells.map((cell) => [cell.start, cell.status]));
  const begin = toMinutes(sel.start);
  const out: CellStatus[] = [];
  for (let t = begin; t < begin + sel.duration; t += SLOT_MINUTES) {
    out.push(t >= 24 * 60 ? "UNAVAILABLE" : (byStart.get(minutesToHhmm(t)) ?? "UNAVAILABLE"));
  }
  return out;
}

/**
 * @param prev lưới ngay trước của đúng ngày đó; `null` = lần nạp đầu
 * @param hold đang gửi đơn / chờ "Thử lại": không đổi lựa chọn (AC-02.4, AC-02.5)
 */
export function detectLostSelection(
  prev: Availability | null,
  next: Availability,
  sel: Selection,
  hold: boolean,
): LostSelection | null {
  if (hold || sel.courtId === null || sel.start === null || next.date !== sel.date) return null;
  const full = { ...sel, courtId: sel.courtId, start: sel.start };
  const after = rangeStatuses(next, full);

  if (prev === null) {
    // Lần nạp đầu: chỉ báo khi ô bắt đầu là "Đã đặt"
    return after?.[0] === "BOOKED"
      ? {
          courtId: full.courtId,
          date: full.date,
          start: full.start,
          duration: full.duration,
          reason: "BOOKED",
        }
      : null;
  }
  if (prev.date !== sel.date) return null;
  // Phải từng hợp lệ ở lưới trước: lưới trước đã không chọn được thì không phải "vừa mất"
  const before = rangeStatuses(prev, full);
  if (before === null || before.some((status) => status !== "AVAILABLE")) return null;

  const bad =
    after === null
      ? "UNAVAILABLE"
      : after.find((status): status is Exclude<CellStatus, "AVAILABLE"> => status !== "AVAILABLE");
  if (bad === undefined) return null;
  return {
    courtId: full.courtId,
    date: full.date,
    start: full.start,
    duration: full.duration,
    reason: REASON_OF[bad],
  };
}

/** Câu thông báo theo mẫu BR-07; "đã qua" dùng riêng cả câu. */
export function lostMessage(lost: LostSelection): string {
  if (lost.reason === "PAST") return "Giờ này đã qua, vui lòng chọn giờ khác";
  const range = formatRangeFrom(lost.start, lost.duration);
  const why = lost.reason === "BOOKED" ? "vừa được đặt" : "không còn nhận đặt";
  return `Khung giờ ${range} ${why}. Vui lòng chọn giờ khác`;
}
