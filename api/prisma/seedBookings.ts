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

// ----- Đơn hôm nay cho lịch nhân viên (design staff-schedule mục 3 "Seed", TL-4, Q-QA-05) -----
// Mốc t0 = mốc 30 phút kế tiếp tính từ lúc chạy seed (đúng mốc thì lấy chính mốc). Mọi đơn tính
// theo t0 nên lúc nào chạy seed cũng có đủ trạng thái, miễn là còn trong giờ mở cửa: chạy trong
// 08:00 – 19:00 (giờ VN) để không đơn nào bị bỏ. Đơn ngoài giờ mở cửa / qua ngày / trùng giờ → bỏ
// và in lý do (không lỗi).

export const ceilToSlot = (now: Date): Date =>
  new Date(Math.ceil(now.getTime() / STEP_MS) * STEP_MS);

export type StaffTodayStatus = "CONFIRMED" | "CHECKED_IN" | "CANCELLED";

export type StaffTodayPlan = {
  label: string;
  // Khoá "slug/tên sân" như courtIds trong seed.ts
  court: string;
  // Phút lệch so với t0 và độ dài
  offset: number;
  minutes: number;
  status: StaffTodayStatus;
};

// Đơn một lần hôm nay của khach2@demo.local (design mục 3)
export const STAFF_TODAY_PLANS: readonly StaffTodayPlan[] = [
  {
    label: "đã check-in",
    court: "clb-pickleball-sao-mai/Sân 1",
    offset: -150,
    minutes: 90,
    status: "CHECKED_IN",
  },
  {
    label: "đang diễn ra, khách tới muộn",
    court: "clb-pickleball-sao-mai/Sân 2",
    offset: -60,
    minutes: 90,
    status: "CONFIRMED",
  },
  {
    label: "trong cửa sổ check-in",
    court: "clb-pickleball-sao-mai/Sân 3",
    offset: 0,
    minutes: 60,
    status: "CONFIRMED",
  },
  {
    label: "chưa tới giờ check-in",
    court: "clb-pickleball-sao-mai/Sân 1",
    offset: 120,
    minutes: 90,
    status: "CONFIRMED",
  },
  {
    label: "đã huỷ (không hiện)",
    court: "clb-pickleball-sao-mai/Sân 2",
    offset: 180,
    minutes: 60,
    status: "CANCELLED",
  },
  {
    label: "Ánh Dương",
    court: "san-the-thao-anh-duong/Sân bóng 1",
    offset: 60,
    minutes: 90,
    status: "CONFIRMED",
  },
  {
    label: "sân ngừng hoạt động",
    court: "san-the-thao-anh-duong/Sân cầu lông 2",
    offset: 90,
    minutes: 60,
    status: "CONFIRMED",
  },
];

// Chuỗi định kỳ 4 tuần của khach2: buổi 1 tuần trước (CHECKED_IN), buổi 2 hôm nay ("Định kỳ 2/4")
export const STAFF_TODAY_SERIES = {
  court: "clb-pickleball-sao-mai/Sân 3",
  offset: 150,
  minutes: 90,
  weeks: 4,
} as const;

// Phút check-in trước giờ chơi của đơn mẫu đã check-in
export const SEED_CHECKED_IN_BEFORE_MINUTES = 8;

export const planStart = (t0: Date, offsetMinutes: number): Date =>
  new Date(t0.getTime() + offsetMinutes * MINUTE_MS);

// Lý do bỏ một đơn mẫu "hôm nay" (null = hợp lệ): bắt đầu khác ngày VN `date`, qua nửa đêm, ngoài
// giờ mở cửa của cụm.
export const todaySlotProblem = (
  date: string,
  startAt: Date,
  endAt: Date,
  venueHours: { openTime: string; closeTime: string },
): string | null => {
  if (vietnamDateString(startAt) !== date) return `không thuộc ngày ${date}`;
  const start = toVietnamParts(startAt).minuteOfDay;
  const end = start + Math.round((endAt.getTime() - startAt.getTime()) / MINUTE_MS);
  if (end > 24 * 60) return "qua ngày hôm sau";
  if (start < hhmmToMinutes(venueHours.openTime)) return "trước giờ mở cửa";
  if (end > hhmmToMinutes(venueHours.closeTime)) return "vượt giờ đóng cửa";
  return null;
};
