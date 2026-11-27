import type { Prisma } from "../../generated/prisma/client";
import { MINUTE_MS, overlaps, minutesToHhmm } from "../../utils/time";
import {
  type PricedSlot,
  type Slot,
  calcPriceFromRules,
  findGaps,
  isWithinHours,
  toSlot,
} from "../pricing/pricing.calc";

// Hàm thuần của tra cứu công khai (design venue-browse 2.2): làm việc trên PHÚT TRONG NGÀY
// (0–1440, "24:00" = 1440 – ADR-0004) và các Date truyền vào. Không đụng DB, không gọi new Date()
// (thời điểm "bây giờ" luôn do nơi gọi truyền vào để test cố định được).

export type RuleRow = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  pricePerHour: Prisma.Decimal;
};

export type BookingSpan = { startAt: Date; endAt: Date };

export type PriceGroup = {
  days: number[];
  slots: Array<{ startTime: string; endTime: string; pricePerHour: string }>;
};

export type CellStatus = "AVAILABLE" | "BOOKED" | "UNAVAILABLE" | "PAST";
export type Cell = { start: string; status: CellStatus };

// Thứ tự hiển thị ngày: Thứ 2 → Chủ nhật (0 = Chủ nhật, cùng quy ước với price_rules).
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

// Bước ô lưới giờ (Q5) và độ dài khung kiểm tra "còn trống" ở danh sách (Q4).
export const SLOT_MINUTES = 30;

// Số sân trống tối nay (ui-polish đợt 3, mục 1). "Tối nay" = 17:00–22:00 giờ VN của hôm nay, giao
// với giờ mở cửa; sân trống khi còn ít nhất một khoảng liền 60 phút bắt đầu ở mốc 30 phút.
export const TONIGHT_START = 17 * 60;
export const TONIGHT_END = 22 * 60;
export const TONIGHT_FREE_MINUTES = 60;

// Các phút bắt đầu hợp lệ của khoảng 60 phút trong tối nay: mốc 30 phút, trong giờ mở cửa, kết
// thúc không quá 22:00 / giờ đóng cửa, và bắt đầu SAU `nowMinute` (làm tròn lên mốc kế tiếp).
// Rỗng nghĩa là không còn khoảng nào (kết quả `null`).
export const tonightStarts = (open: number, close: number, nowMinute: number): number[] => {
  const from = Math.max(
    Math.ceil(Math.max(TONIGHT_START, open) / SLOT_MINUTES) * SLOT_MINUTES,
    (Math.floor(nowMinute / SLOT_MINUTES) + 1) * SLOT_MINUTES,
  );
  const to = Math.min(TONIGHT_END, close);
  const starts: number[] = [];
  for (let s = from; s + TONIGHT_FREE_MINUTES <= to; s += SLOT_MINUTES) starts.push(s);
  return starts;
};

// Đếm sân còn ít nhất một khoảng trống trong `starts`. `bookingsByCourt`: đơn còn giữ chỗ.
// `rules`: khung giá HÔM NAY của sân; khoảng chạm phần chưa có giá không tính là trống (giống lưới
// giờ trống – ô UNAVAILABLE, và giống lúc đặt). null khi `starts` rỗng; 0 khi còn khung nhưng mọi
// sân kín hoặc chưa có giá.
export const countFreeCourtsTonight = (args: {
  courts: Array<{ id: number; rules: PricedSlot[] }>;
  starts: number[];
  dayStartUtc: Date;
  bookingsByCourt: Map<number, BookingSpan[]>;
}): number | null => {
  const { courts, starts, dayStartUtc, bookingsByCourt } = args;
  if (starts.length === 0) return null;
  return courts.filter(({ id, rules }) => {
    const bookings = bookingsByCourt.get(id) ?? [];
    return starts.some((s) => {
      if (calcPriceFromRules(rules, s, s + TONIGHT_FREE_MINUTES) === null) return false;
      const start = new Date(dayStartUtc.getTime() + s * MINUTE_MS);
      const end = new Date(start.getTime() + TONIGHT_FREE_MINUTES * MINUTE_MS);
      return !bookings.some((b) => overlaps(start, end, b.startAt, b.endAt));
    });
  }).length;
};

// BR-06. Giá mỗi giờ thấp nhất trong các khung có phần nằm trong giờ mở cửa
// (rule.start < close && rule.end > open), xét mọi ngày trong tuần. null khi không có khung nào.
export const minPriceWithinHours = (
  rules: RuleRow[],
  open: number,
  close: number,
): Prisma.Decimal | null => {
  let min: Prisma.Decimal | null = null;
  for (const rule of rules) {
    const slot = toSlot(rule);
    if (!overlaps(slot.start, slot.end, open, close)) continue;
    if (min === null || rule.pricePerHour.lt(min)) min = rule.pricePerHour;
  }
  return min;
};

// BR-08, Q9. Bảng giá công khai của một sân con: cắt khung về [open, close), bỏ khung nằm ngoài,
// sắp theo giờ; gom các ngày có danh sách khung giống hệt nhau. Nhóm xếp theo ngày đầu tiên của
// nhóm (Thứ 2 → Chủ nhật), `days` trong nhóm theo DAY_ORDER. Ngày không có khung → slots [].
export const groupPriceTable = (rules: RuleRow[], open: number, close: number): PriceGroup[] => {
  const groups = new Map<string, PriceGroup>();
  for (const day of DAY_ORDER) {
    const slots = rules
      .filter((r) => r.dayOfWeek === day)
      .map(toSlot)
      .filter((s) => overlaps(s.start, s.end, open, close))
      .map((s) => ({ ...s, start: Math.max(s.start, open), end: Math.min(s.end, close) }))
      .sort((a, b) => a.start - b.start || a.end - b.end)
      .map((s) => ({
        startTime: minutesToHhmm(s.start),
        endTime: minutesToHhmm(s.end),
        pricePerHour: s.pricePerHour.toString(),
      }));
    const key = JSON.stringify(slots);
    const group = groups.get(key);
    if (group) group.days.push(day);
    else groups.set(key, { days: [day], slots });
  }
  return [...groups.values()];
};

// BR-04, Q4. Sân con còn trống trọn khung [slotStartUtc, slotEndUtc) không: khung nằm trong giờ
// mở cửa, được bảng giá của ngày đó phủ kín, chưa bắt đầu (start > now) và không trùng đơn nào
// trong `bookings` (đơn CANCELLED đã bị lọc ở câu truy vấn).
export const isCourtFreeFor = (args: {
  rules: PricedSlot[];
  open: number;
  close: number;
  slotStartUtc: Date;
  slotEndUtc: Date;
  startMinute: number;
  now: Date;
  bookings: BookingSpan[];
}): boolean => {
  const { rules, open, close, slotStartUtc, slotEndUtc, startMinute, now, bookings } = args;
  const endMinute =
    startMinute + Math.round((slotEndUtc.getTime() - slotStartUtc.getTime()) / MINUTE_MS);
  if (!isWithinHours({ start: startMinute, end: endMinute }, open, close)) return false;
  if (calcPriceFromRules(rules, startMinute, endMinute) === null) return false;
  if (slotStartUtc.getTime() <= now.getTime()) return false;
  return !bookings.some((b) => overlaps(slotStartUtc, slotEndUtc, b.startAt, b.endAt));
};

// BR-09. Ô 30 phút từ open tới close (ô cuối bắt đầu close − 30) của ngày có 00:00 giờ VN là
// dayStartUtc. Trạng thái ưu tiên: PAST (ô bắt đầu ≤ now) → BOOKED (trùng một đơn) →
// UNAVAILABLE (ô chạm khoảng chưa có giá) → AVAILABLE. Khoảng hở tính một lần bằng findGaps.
export const buildCourtCells = (args: {
  dayStartUtc: Date;
  open: number;
  close: number;
  rules: Slot[];
  bookings: BookingSpan[];
  now: Date;
}): Cell[] => {
  const { dayStartUtc, open, close, rules, bookings, now } = args;
  const gaps = findGaps(rules, open, close);
  const cells: Cell[] = [];
  for (let m = open; m + SLOT_MINUTES <= close; m += SLOT_MINUTES) {
    const cellStart = new Date(dayStartUtc.getTime() + m * MINUTE_MS);
    const cellEnd = new Date(cellStart.getTime() + SLOT_MINUTES * MINUTE_MS);
    let status: CellStatus = "AVAILABLE";
    if (cellStart.getTime() <= now.getTime()) status = "PAST";
    else if (bookings.some((b) => overlaps(cellStart, cellEnd, b.startAt, b.endAt))) {
      status = "BOOKED";
    } else if (gaps.some((g) => overlaps(m, m + SLOT_MINUTES, g.start, g.end))) {
      status = "UNAVAILABLE";
    }
    cells.push({ start: minutesToHhmm(m), status });
  }
  return cells;
};
