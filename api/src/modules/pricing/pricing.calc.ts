import { Prisma } from "../../generated/prisma/client";
import { hhmmToMinutes, minutesToHhmm, overlaps } from "../../utils/time";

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

// "06:00 – 17:00" để ghép câu lỗi tiếng Việt.
export const formatRange = (start: number, end: number): string =>
  `${minutesToHhmm(start)} – ${minutesToHhmm(end)}`;

const byStart = <T extends Slot>(a: T, b: T) => a.start - b.start || a.end - b.end;

// Vòng quét con trỏ của calcPriceDetail (tổng và chi tiết cùng một lần quét), để hai
// kết quả không bao giờ lệch nhau (design booking 2.2). Mỗi đoạn là phần của đơn nằm trong MỘT
// khung giá; null khi có phút không thuộc khung nào (hở giá, qua nửa đêm, đơn rỗng).
const scanPricedSegments = (
  rules: PricedSlot[],
  start: number,
  end: number,
): PricedSlot[] | null => {
  if (end <= start) return null;
  const sorted = [...rules].sort(byStart);
  const segments: PricedSlot[] = [];
  let cursor = start;

  for (const rule of sorted) {
    if (cursor >= end) break;
    if (rule.end <= cursor || rule.start >= end) continue;
    if (rule.start > cursor) return null; // khoảng hở [cursor, rule.start)
    const segEnd = Math.min(rule.end, end);
    segments.push({ start: cursor, end: segEnd, pricePerHour: rule.pricePerHour });
    cursor = segEnd;
  }
  if (cursor < end) return null;
  return segments;
};

export type PriceBreakdownItem = {
  start: string; // "HH:mm" giờ VN, kết thúc lúc nửa đêm là "24:00" (ADR-0004)
  end: string;
  pricePerHour: Prisma.Decimal;
  amount: Prisma.Decimal; // luôn là số nguyên (đồng)
};

export type PriceDetail = { totalPrice: Prisma.Decimal; breakdown: PriceBreakdownItem[] };

const roundVnd = (x: Prisma.Decimal) => x.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);

// BR-07 + chi tiết theo khung (design booking 2.2), MỘT vòng quét cho cả hai:
// - tổng = Σ (phút trùng với khung × giá mỗi giờ) ÷ 60, làm tròn MỘT LẦN ở tổng tới đồng (nửa lên);
// - mỗi dòng breakdown là phần của đơn nằm trong một khung (hai khung liền nhau cùng giá vẫn là hai
//   dòng). Giá là bội 1.000 (PRICE_STEP) và phút là bội 30 nên amount vốn là số nguyên; dữ liệu cũ
//   lỡ có giá lẻ thì mỗi dòng làm tròn tới đồng và DÒNG CUỐI nhận phần chênh, để luôn có
//   Σ amount === totalPrice và không dòng nào có số lẻ (review gợi ý 9).
// null khi có phút nào không thuộc khung nào. Quét bằng con trỏ nên dữ liệu cũ lỡ chồng nhau cũng
// không bị tính một phút hai lần.
export const calcPriceDetail = (
  rules: PricedSlot[],
  start: number,
  end: number,
): PriceDetail | null => {
  const segments = scanPricedSegments(rules, start, end);
  if (segments === null) return null;
  // Đơn vị: đồng × phút / giờ (chia 60 ở cuối)
  const weighted = segments.map((seg) => seg.pricePerHour.mul(seg.end - seg.start));
  const totalPrice = roundVnd(
    weighted.reduce((acc, x) => acc.add(x), new Prisma.Decimal(0)).div(60),
  );

  const amounts = weighted.map((x) => roundVnd(x.div(60)));
  const last = amounts.length - 1;
  const rest = amounts.slice(0, last).reduce((acc, x) => acc.add(x), new Prisma.Decimal(0));
  amounts[last] = totalPrice.sub(rest);

  const breakdown = segments.map((seg, i) => ({
    start: minutesToHhmm(seg.start),
    end: minutesToHhmm(seg.end),
    pricePerHour: seg.pricePerHour,
    amount: amounts[i] ?? new Prisma.Decimal(0),
  }));
  return { totalPrice, breakdown };
};

// Chỉ tổng (lưới giờ, lọc "còn trống" chỉ cần biết có giá hay không).
export const calcPriceFromRules = (
  rules: PricedSlot[],
  start: number,
  end: number,
): Prisma.Decimal | null => calcPriceDetail(rules, start, end)?.totalPrice ?? null;

// Chỉ chi tiết (cùng kết quả với calcPriceDetail(...).breakdown).
export const priceBreakdown = (
  rules: PricedSlot[],
  start: number,
  end: number,
): PriceBreakdownItem[] | null => calcPriceDetail(rules, start, end)?.breakdown ?? null;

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

// BR-04 mở rộng cho nhập Excel (design excel-import 3.6): MỌI cặp khung chồng nhau, không chỉ cặp đầu.
// Trả các cặp [i, j] (i < j, chỉ số theo mảng gốc), sắp theo i rồi j. Quét theo giờ bắt đầu và chỉ so
// với các khung còn "đang mở" (kết thúc sau giờ bắt đầu của khung hiện tại), dùng `overlaps` nên
// khung kề nhau không tính là chồng và hai khung giống hệt nhau là chồng.
export const findAllOverlaps = (rules: Slot[]): [number, number][] => {
  const order = rules.map((r, i) => ({ ...r, i })).sort((a, b) => byStart(a, b) || a.i - b.i);
  const pairs: [number, number][] = [];
  let active: (Slot & { i: number })[] = [];
  for (const cur of order) {
    active = active.filter((a) => a.end > cur.start);
    for (const other of active) {
      if (overlaps(cur.start, cur.end, other.start, other.end)) {
        pairs.push(cur.i < other.i ? [cur.i, other.i] : [other.i, cur.i]);
      }
    }
    active.push(cur);
  }
  return pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};

// "06:00 – 23:00" và câu lỗi giờ mở cửa dùng chung cho sửa tay (pricing.service.ts) và nhập Excel.
export const hoursText = (open: string, close: string): string => `${open} – ${close}`;
export const withinHoursMessage = (open: string, close: string): string =>
  `Khung giờ phải nằm trong giờ mở cửa ${hoursText(open, close)}`;
