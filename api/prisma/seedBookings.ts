import type { Prisma } from "../src/generated/prisma/client";
import { type PricedSlot, calcPriceFromRules } from "../src/modules/pricing/pricing.calc";
import { MAX_DURATION_MINUTES } from "../src/modules/bookings/booking.schema";
import { hhmmToMinutes, toVietnamParts, vietnamDateString } from "../src/utils/time";

// Đơn mẫu "hôm nay" của khach2@demo.local (design venue-browse mục 3, Q-QA-10, TL-12). Tách khỏi
// seed.ts để unit test được (seed.ts chạy main() ngay khi import).

const MINUTE_MS = 60_000;
const STEP_MS = 30 * MINUTE_MS;
export const TODAY_LEAD_MS = 2 * 60 * MINUTE_MS; // bắt đầu sau bây giờ ít nhất 2 giờ
export const TODAY_DURATION_MINUTES = 60;

export type TodaySlot =
  | { ok: true; startAt: Date; endAt: Date; totalPrice: Prisma.Decimal }
  | { ok: false; reason: string };

// Bắt đầu = mốc 30 phút (:00 / :30 giờ VN) kế tiếp sau now + 2 giờ (đúng mốc thì lấy chính mốc
// đó), dài 60 phút. Giờ VN lệch UTC đúng 7 giờ nên làm tròn trên mốc UTC cũng là mốc giờ VN.
// Bỏ qua khi: rơi sang ngày VN hôm sau, bắt đầu trước giờ mở cửa, kết thúc sau giờ đóng cửa,
// hoặc khung không được bảng giá (`rules` của đúng thứ hôm nay) phủ kín.
export const nextTodaySlot = (
  now: Date,
  venueHours: { openTime: string; closeTime: string },
  rules: PricedSlot[],
): TodaySlot => {
  const start = Math.ceil((now.getTime() + TODAY_LEAD_MS) / STEP_MS) * STEP_MS;
  const startAt = new Date(start);
  const endAt = new Date(start + TODAY_DURATION_MINUTES * MINUTE_MS);
  if (vietnamDateString(startAt) !== vietnamDateString(now)) {
    return { ok: false, reason: "sang ngày hôm sau" };
  }
  const startMinute = toVietnamParts(startAt).minuteOfDay;
  const endMinute = startMinute + TODAY_DURATION_MINUTES;
  if (startMinute < hhmmToMinutes(venueHours.openTime)) {
    return { ok: false, reason: "trước giờ mở cửa" };
  }
  if (endMinute > hhmmToMinutes(venueHours.closeTime)) {
    return { ok: false, reason: "vượt giờ đóng cửa" };
  }
  const totalPrice = calcPriceFromRules(rules, startMinute, endMinute);
  if (totalPrice === null) return { ok: false, reason: "khung chưa có giá" };
  return { ok: true, startAt, endAt, totalPrice };
};

// Bất biến "mọi đơn dài ≤ MAX_DURATION_MINUTES" (design my-account 2.2 [Q-QA-05]): tab "Sắp tới" dựa
// vào nó để quét theo khoảng index. Đơn seed không đi qua assertBookingWindow nên tự kiểm ở đây.
export const assertSeedDuration = (label: string, startAt: Date, endAt: Date): void => {
  const minutes = (endAt.getTime() - startAt.getTime()) / MINUTE_MS;
  if (!(minutes > 0) || minutes > MAX_DURATION_MINUTES) {
    throw new Error(
      `Seed: đơn ${label} dài ${minutes} phút, phải trong (0, ${MAX_DURATION_MINUTES}]`,
    );
  }
};
