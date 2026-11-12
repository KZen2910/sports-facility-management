import { Prisma } from "../src/generated/prisma/client";
import { findGaps, findOverlap, toSlot } from "../src/modules/pricing/pricing.calc";
import { hhmmToMinutes } from "../src/utils/time";

// Bảng giá mẫu của seed (design pricing mục 3, Q13): sinh khung theo GIỜ MỞ CỬA của từng cụm,
// phủ kín, không chồng nhau, để demo đặt sân không gặp NO_PRICE_RULE. Tách khỏi seed.ts để unit
// test được (seed.ts chạy main() ngay khi import).

export type PriceTable = { normal: number; peak: number; weekend: number };

// Mốc chuyển sang giờ cao điểm ngày thường
export const PEAK_START = "17:00";

const vnd = (amount: number) => new Prisma.Decimal(amount);

// Ngày thường (T2–T6): open – 17:00 giá thường, 17:00 – close giá cao điểm (một khung nếu cụm
// đóng cửa trước / đúng 17:00, hoặc mở từ 17:00). Thứ 7, Chủ nhật: open – close giá cuối tuần.
export const priceRulesFor = (
  courtId: number,
  p: PriceTable,
  openTime: string,
  closeTime: string,
): Prisma.PriceRuleCreateManyInput[] => {
  const open = hhmmToMinutes(openTime);
  const close = hhmmToMinutes(closeTime);
  const peak = hhmmToMinutes(PEAK_START);
  const rule = (dayOfWeek: number, startTime: string, endTime: string, price: number) => ({
    courtId,
    dayOfWeek,
    startTime,
    endTime,
    pricePerHour: vnd(price),
  });

  const rules: Prisma.PriceRuleCreateManyInput[] = [];
  for (let day = 0; day <= 6; day++) {
    if (day === 0 || day === 6) {
      rules.push(rule(day, openTime, closeTime, p.weekend));
    } else if (close <= peak) {
      rules.push(rule(day, openTime, closeTime, p.normal));
    } else if (open >= peak) {
      rules.push(rule(day, openTime, closeTime, p.peak));
    } else {
      rules.push(rule(day, openTime, PEAK_START, p.normal));
      rules.push(rule(day, PEAK_START, closeTime, p.peak));
    }
  }
  return rules;
};

// Seed tự kiểm: mọi ngày phủ kín giờ mở cửa và không có khung chồng nhau; sai thì ném lỗi.
export const assertFullCoverage = (
  label: string,
  rules: { dayOfWeek: number; startTime: string; endTime: string }[],
  openTime: string,
  closeTime: string,
): void => {
  const open = hhmmToMinutes(openTime);
  const close = hhmmToMinutes(closeTime);
  for (let day = 0; day <= 6; day++) {
    const slots = rules.filter((r) => r.dayOfWeek === day).map(toSlot);
    if (findGaps(slots, open, close).length > 0) {
      throw new Error(`Seed: ${label} ngày ${day} còn khoảng chưa có giá`);
    }
    if (findOverlap(slots)) {
      throw new Error(`Seed: ${label} ngày ${day} có khung giá chồng nhau`);
    }
  }
};

// Cố ý bỏ một khoảng giá (ví dụ "11:00"–"13:00") khỏi mọi ngày để demo ô "Nghỉ – không nhận đặt"
// trên lưới giờ (design venue-browse mục 3). Khung chứa khoảng này bị tách thành phần trước / sau.
export const withPriceGap = (
  rules: Prisma.PriceRuleCreateManyInput[],
  gapStart: string,
  gapEnd: string,
): Prisma.PriceRuleCreateManyInput[] => {
  const gs = hhmmToMinutes(gapStart);
  const ge = hhmmToMinutes(gapEnd);
  return rules.flatMap((r) => {
    const start = hhmmToMinutes(r.startTime);
    const end = hhmmToMinutes(r.endTime);
    if (end <= gs || start >= ge) return [r];
    const parts: Prisma.PriceRuleCreateManyInput[] = [];
    if (start < gs) parts.push({ ...r, endTime: gapStart });
    if (end > ge) parts.push({ ...r, startTime: gapEnd });
    return parts;
  });
};
