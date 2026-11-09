import { Prisma } from "../../generated/prisma/client";
import { hhmmToMinutes, overlaps } from "../../utils/time";

// Hàm thuần của bảng giá (design 2.2, ADR-0005): làm việc trên PHÚT TRONG NGÀY (0–1440),
// không đụng DB, không đụng Date. Khoảng luôn hiểu là nửa mở [start, end).

export type Slot = { start: number; end: number };
export type PricedSlot = Slot & { pricePerHour: Prisma.Decimal };

// Dòng price_rules (giờ "HH:mm", "24:00" là cuối ngày – ADR-0004) → phút.
export const toSlot = <T extends { startTime: string; endTime: string }>(rule: T): T & Slot => ({
  ...rule,
  start: hhmmToMinutes(rule.startTime),
  end: hhmmToMinutes(rule.endTime),
});

// 1440 → "24:00", 1050 → "17:30".
export const minutesToHhmm = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

// "06:00 – 17:00" để ghép câu lỗi tiếng Việt.
export const formatRange = (start: number, end: number): string =>
  `${minutesToHhmm(start)} – ${minutesToHhmm(end)}`;

const byStart = <T extends Slot>(a: T, b: T) => a.start - b.start || a.end - b.end;

// BR-07. Tổng giá của đơn [start, end) = Σ (phút trùng với khung × giá mỗi giờ) ÷ 60,
// làm tròn MỘT LẦN ở tổng tới đồng (nửa lên). null khi có phút nào không thuộc khung nào.
// Quét bằng con trỏ nên dữ liệu cũ lỡ chồng nhau cũng không bị tính một phút hai lần.
export const calcPriceFromRules = (
  rules: PricedSlot[],
  start: number,
  end: number,
): Prisma.Decimal | null => {
  if (end <= start) return null;
  const sorted = [...rules].sort(byStart);
  let cursor = start;
  // Đơn vị: đồng × phút / giờ (chia 60 ở cuối)
  let sum = new Prisma.Decimal(0);

  for (const rule of sorted) {
    if (cursor >= end) break;
    if (rule.end <= cursor || rule.start >= end) continue;
    if (rule.start > cursor) return null; // khoảng hở [cursor, rule.start)
    const segEnd = Math.min(rule.end, end);
    sum = sum.add(rule.pricePerHour.mul(segEnd - cursor));
    cursor = segEnd;
  }
  if (cursor < end) return null;

  return sum.div(60).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
};

// BR-09. Các khoảng trong [open, close) chưa được khung nào phủ (theo thứ tự giờ).
// Khung vượt ra ngoài giờ mở cửa chỉ tính phần nằm trong; khung kề nhau không tạo khoảng rỗng.
export const findGaps = (rules: Slot[], open: number, close: number): Slot[] => {
  const gaps: Slot[] = [];
  let cursor = open;
  for (const rule of [...rules].sort(byStart)) {
    if (cursor >= close) break;
    if (rule.end <= cursor) continue;
    if (rule.start >= close) break;
    if (rule.start > cursor) gaps.push({ start: cursor, end: rule.start });
    cursor = Math.max(cursor, rule.end);
  }
  if (cursor < close) gaps.push({ start: cursor, end: close });
  return gaps;
};

// BR-03 (vế sau). Khung nằm trọn trong giờ mở cửa (được chạm hai mép).
export const isWithinHours = (rule: Slot, open: number, close: number): boolean =>
  open <= rule.start && rule.end <= close;

// BR-04. Cặp chồng nhau đầu tiên theo thứ tự giờ bắt đầu (Q-QA-04: chỉ báo một cặp).
// `index` là khung BẮT ĐẦU SAU (để gắn lỗi), `otherIndex` là khung kia; chỉ số theo mảng gốc.
export const findOverlap = (rules: Slot[]): { index: number; otherIndex: number } | null => {
  const order = rules.map((r, i) => ({ ...r, i })).sort((a, b) => byStart(a, b) || a.i - b.i);
  // Khung kết thúc muộn nhất trong số các khung đã duyệt: khung sau chồng với nó nếu bắt đầu trước
  let widest: (Slot & { i: number }) | undefined;
  for (const cur of order) {
    if (widest && overlaps(cur.start, cur.end, widest.start, widest.end)) {
      return { index: cur.i, otherIndex: widest.i };
    }
    if (!widest || cur.end > widest.end) widest = cur;
  }
  return null;
};
