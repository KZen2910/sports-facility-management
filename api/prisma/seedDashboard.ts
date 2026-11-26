import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, CancelActor } from "../src/generated/prisma/enums";
import {
  addMonthsToMonthStart,
  lastDayOfMonth,
  monthStartOf,
} from "../src/modules/admin-dashboard/dashboard.periods";
import { type PricedSlot, calcPriceFromRules } from "../src/modules/pricing/pricing.calc";
import {
  MINUTE_MS,
  addDaysToDateString,
  dayOfWeekOfDateString,
  hhmmToMinutes,
  overlaps,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../src/utils/time";

// Đơn mẫu cho trang tổng quan admin (design admin-dashboard 3.1, Q14, TL-9). Hàm THUẦN (không đọc DB,
// không đọc giờ máy): seed.ts nạp sân / bảng giá / đơn có sẵn rồi gọi planDashboardBookings. Tách khỏi
// seed.ts để unit test được (seed.ts chạy main() ngay khi import).
//
// Khoảng: ngày 1 tháng trước → hết tháng này (giờ VN). Mỗi sân con đang hoạt động mỗi ngày 2–5 đơn
// 60 / 90 phút: dày ở 17:00–21:00 và cuối tuần, thưa buổi trưa (biểu đồ có giờ "vắng" < 30% và giờ
// kín ≥ 70%). Không chồng giờ với nhau và với đơn có sẵn (kể cả đơn đã huỷ, để ô "Trống" mẫu của
// khach2 / customer vẫn trống). Giá theo bảng giá (calcPriceFromRules) – không gõ tay.

export type DashboardSeedCourt = {
  id: number;
  openTime: string;
  closeTime: string;
  // Khung giá theo thứ (0 = Chủ Nhật … 6 = Thứ Bảy), phút trong ngày
  rulesByDay: ReadonlyMap<number, PricedSlot[]>;
};

export type ExistingBooking = { courtId: number; startAt: Date; endAt: Date };

export type DashboardSeedBooking = {
  userId: number;
  courtId: number;
  startAt: Date;
  endAt: Date;
  totalPrice: Prisma.Decimal;
  status: BookingStatus;
  createdAt: Date;
  checkedInAt: Date | null;
  cancelledAt: Date | null;
  cancelledBy: CancelActor | null;
};

export type PlanInput = {
  now: Date;
  courts: readonly DashboardSeedCourt[];
  customerIds: readonly number[];
  existing: readonly ExistingBooking[];
  rng: () => number; // [0, 1)
};

export const CHECKED_IN_BEFORE_MINUTES = 5;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const STEP_MINUTES = 30;

// PRNG có hạt giống (mulberry32): cùng hạt giống → cùng dãy số
export const seededRng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Hạt giống theo ngày VN (số liệu ổn định giữa các lần seed cùng ngày): "2026-11-26" → 20261126
export const seedOfDate = (date: string): number => Number(date.replaceAll("-", ""));

// [ngày 1 tháng trước, ngày cuối tháng này] theo lịch VN
export const dashboardSeedRange = (now: Date): { from: string; to: string } => {
  const month = monthStartOf(vietnamDateString(now));
  return { from: addMonthsToMonthStart(month, -1), to: lastDayOfMonth(month) };
};

// Trọng số giờ bắt đầu (phút trong ngày): cao điểm tối 18:00–19:30, trưa rất thưa
const startWeight = (minute: number): number => {
  const h = minute / 60;
  if (h >= 18 && h < 20) return 12;
  if (h >= 17 && h < 21) return 6;
  if (h >= 6 && h < 9) return 2;
  if (h >= 11 && h < 14) return 0.15;
  return 1;
};

const pickWeighted = <T>(items: readonly T[], weight: (x: T) => number, r: number): T | null => {
  const total = items.reduce((s, x) => s + weight(x), 0);
  if (total <= 0) return null;
  let acc = r * total;
  for (const x of items) {
    acc -= weight(x);
    if (acc < 0) return x;
  }
  return items[items.length - 1] ?? null;
};

// Đơn ĐẦU của mỗi sân mỗi ngày bắt đầu quanh 18:00 (giờ kín nhất của biểu đồ ≥ 70%)
const anchorWeight = (minute: number): number =>
  minute === 18 * 60 ? 10 : minute === 17 * 60 + 30 || minute === 18 * 60 + 30 ? 1 : 0;

// Số đơn mỗi sân mỗi ngày: ngày thường 2, cuối tuần 3–5 (≈ 1.400–1.500 đơn với 10 sân seed)
const countFor = (weekend: boolean, r: number): number =>
  weekend ? (r < 0.7 ? 3 : r < 0.95 ? 4 : 5) : 2;

type Slot = { courtId: number; startAt: Date; endAt: Date; totalPrice: Prisma.Decimal };

// Bước 1: chọn khung giờ (không chồng nhau, trong giờ mở cửa, có giá)
const planSlots = (input: PlanInput, from: string, to: string): Slot[] => {
  const { courts, existing, rng } = input;
  const taken = new Map<number, ExistingBooking[]>();
  for (const e of existing) taken.set(e.courtId, [...(taken.get(e.courtId) ?? []), e]);

  const slots: Slot[] = [];
  for (let date = from; date <= to; date = addDaysToDateString(date, 1)) {
    const dow = dayOfWeekOfDateString(date);
    const weekend = dow === 0 || dow === 6;
    const dayStart = vietnamDayStartUtc(date).getTime();
    for (const court of courts) {
      const open = hhmmToMinutes(court.openTime);
      const close = hhmmToMinutes(court.closeTime);
      const rules = court.rulesByDay.get(dow) ?? [];
      const busy = taken.get(court.id) ?? [];
      const want = countFor(weekend, rng());
      let made = 0;
      for (let attempt = 0; attempt < want * 6 && made < want; attempt++) {
        const minutes = rng() < 0.5 ? 60 : 90;
        const starts: number[] = [];
        for (let m = open; m + minutes <= close; m += STEP_MINUTES) starts.push(m);
        // Cụm đóng trước 18:00 / không có mốc quanh 18:00 → chọn theo trọng số thường
        const r = rng();
        const start =
          (attempt === 0 ? pickWeighted(starts, anchorWeight, r) : null) ??
          pickWeighted(starts, startWeight, r);
        if (start === null) break;
        const startAt = new Date(dayStart + start * MINUTE_MS);
        const endAt = new Date(dayStart + (start + minutes) * MINUTE_MS);
        if (busy.some((b) => overlaps(startAt, endAt, b.startAt, b.endAt))) continue;
        const totalPrice = calcPriceFromRules(rules, start, start + minutes);
        if (totalPrice === null) continue; // khung chưa có giá (ví dụ giờ nghỉ trưa của sân)
        busy.push({ courtId: court.id, startAt, endAt });
        slots.push({ courtId: court.id, startAt, endAt, totalPrice });
        made++;
      }
      taken.set(court.id, busy);
    }
  }
  return slots;
};

// Bước 2: trạng thái, chủ đơn, created_at / cancelled_at / checked_in_at theo `now`
export const planDashboardBookings = (input: PlanInput): DashboardSeedBooking[] => {
  const { now, customerIds, rng } = input;
  if (customerIds.length === 0) throw new Error("Seed dashboard: thiếu chủ đơn");
  const { from, to } = dashboardSeedRange(now);
  const nowMs = now.getTime();
  const todayStart = vietnamDayStartUtc(vietnamDateString(now)).getTime();
  // Một mốc trong [todayStart, now] (hôm nay VN, không sau bây giờ)
  const todayMoment = () => new Date(todayStart + Math.floor(rng() * (nowMs - todayStart)));

  const rows = planSlots(input, from, to).map((s, k): DashboardSeedBooking => {
    const startMs = s.startAt.getTime();
    // created_at = 1–7 ngày trước giờ chơi; mốc đó còn ở tương lai hoặc rơi vào hôm nay (đơn sắp
    // tới) → rải trong 6 ngày TRƯỚC hôm nay, để "Mới đặt hôm nay" chỉ gồm vài đơn chọn ở dưới
    const wanted = startMs - (1 + Math.floor(rng() * 7)) * DAY_MS;
    const spread = todayStart - MINUTE_MS - Math.floor(rng() * 6 * DAY_MS);
    const createdAt = new Date(Math.min(wanted < todayStart ? wanted : spread, startMs));
    const past = s.endAt.getTime() <= nowMs;
    const r = rng();
    let status: BookingStatus;
    if (past)
      status =
        r < 0.85
          ? BookingStatus.CHECKED_IN
          : r < 0.95
            ? BookingStatus.CANCELLED
            : BookingStatus.CONFIRMED;
    else status = r < 0.05 ? BookingStatus.CANCELLED : BookingStatus.CONFIRMED;
    // Huỷ: giữa lúc tạo và min(giờ chơi, bây giờ) – "vài ngày trước giờ chơi" với đơn đã qua
    const cancelLimit = Math.min(startMs, nowMs);
    const cancelledAt =
      status === BookingStatus.CANCELLED
        ? new Date(
            createdAt.getTime() +
              Math.floor(rng() * Math.max(0, cancelLimit - createdAt.getTime())),
          )
        : null;
    return {
      userId: customerIds[k % customerIds.length]!,
      courtId: s.courtId,
      startAt: s.startAt,
      endAt: s.endAt,
      totalPrice: s.totalPrice,
      status,
      createdAt,
      checkedInAt:
        status === BookingStatus.CHECKED_IN
          ? new Date(startMs - CHECKED_IN_BEFORE_MINUTES * MINUTE_MS)
          : null,
      cancelledAt,
      cancelledBy: cancelledAt ? CancelActor.CUSTOMER : null,
    };
  });

  // 4 số "Hôm nay" khác 0: 3–5 đơn tương lai được tạo hôm nay, 1–2 đơn tương lai bị huỷ hôm nay
  const future = rows.filter(
    (b) => b.startAt.getTime() > nowMs && b.status === BookingStatus.CONFIRMED,
  );
  const createdToday = 3 + Math.floor(rng() * 3);
  const cancelledToday = 1 + Math.floor(rng() * 2);
  future.slice(0, createdToday).forEach((b) => {
    b.createdAt = todayMoment();
  });
  future.slice(createdToday, createdToday + cancelledToday).forEach((b) => {
    const at = todayMoment();
    b.status = BookingStatus.CANCELLED;
    b.cancelledAt = at;
    b.cancelledBy = CancelActor.CUSTOMER;
    if (b.createdAt > at) b.createdAt = new Date(todayStart);
  });
  return rows;
};

// Dữ liệu cho createMany (giữ nguyên Decimal)
export const toCreateMany = (
  rows: readonly DashboardSeedBooking[],
  checkedInById: number | null,
): Prisma.BookingCreateManyInput[] =>
  rows.map((b) => ({
    ...b,
    totalPrice: new Prisma.Decimal(b.totalPrice),
    checkedInById: b.checkedInAt ? checkedInById : null,
  }));
