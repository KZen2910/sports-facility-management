import { Prisma } from "../../generated/prisma/client";
import { hhmmToMinutes, minutesToHhmm } from "../../utils/time";

// Hàm tính thuần của trang tổng quan (design admin-dashboard 2.2, 2.3, 2.5). Không đọc DB.
// Tiền luôn là Prisma.Decimal (BR-04), không bao giờ đổi sang number.

// ----- So sánh kỳ trước (BR-04, TL-5) -----

export type Direction = "up" | "down" | "same";
export type Comparison = { direction: Direction; changePercent: number | null };

// direction theo DẤU CHÍNH XÁC của (cur − prev): +0,3% vẫn là "up" (web hiện "▲ dưới 1%"), "same"
// chỉ khi bằng đúng. prev = 0 → changePercent null (không chia cho 0). Ngược lại % = diff × 100 / prev
// làm tròn số nguyên ROUND_HALF_UP của Decimal (xa số 0: +4,5 → 5, −4,5 → −5).
export const comparePeriods = (current: Prisma.Decimal, previous: Prisma.Decimal): Comparison => {
  const diff = current.minus(previous);
  const direction: Direction = diff.isZero() ? "same" : diff.isPositive() ? "up" : "down";
  if (previous.isZero()) return { direction, changePercent: null };
  const percent = diff
    .times(100)
    .dividedBy(previous)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  // Số nguyên (|%| nhỏ hơn 2^53 với mọi tổng tiền thực tế) – web định dạng bằng formatInteger
  return { direction, changePercent: percent.isZero() ? 0 : percent.toNumber() };
};

// ----- Lấp đầy (BR-06) -----

// Cụm đang xét: cụm đang hoạt động có ≥ 1 sân con đang hoạt động (Q6)
export type OccupancyVenue = { openTime: string; closeTime: string; activeCourts: number };

const HOUR_MINUTES = 60;

// Trục khung giờ: floor(giờ mở sớm nhất / 60) … ceil(giờ đóng muộn nhất / 60) − 1 (Q5). Cụm không có
// sân con đang hoạt động không mở rộng trục. Không có cụm → trục rỗng.
export const hourAxis = (venues: readonly OccupancyVenue[]): number[] => {
  const open = venues.filter((v) => v.activeCourts > 0);
  if (open.length === 0) return [];
  const first = Math.floor(Math.min(...open.map((v) => hhmmToMinutes(v.openTime))) / HOUR_MINUTES);
  const last =
    Math.ceil(Math.max(...open.map((v) => hhmmToMinutes(v.closeTime))) / HOUR_MINUTES) - 1;
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, k) => first + k);
};

// Số phút cụm mở trong khung [60h, 60(h+1)) – cụm mở 06:30 → khung 6 chỉ có 30 phút
export const openMinutesInHour = (openTime: string, closeTime: string, hour: number): number =>
  Math.max(
    0,
    Math.min(hhmmToMinutes(closeTime), HOUR_MINUTES * (hour + 1)) -
      Math.max(hhmmToMinutes(openTime), HOUR_MINUTES * hour),
  );

// Sức chứa (phút) mỗi khung của trục: Σ theo cụm phút mở × số sân đang hoạt động × số ngày
export const capacityByHour = (
  venues: readonly OccupancyVenue[],
  days: number,
): Map<number, number> => {
  const capacity = new Map<number, number>();
  for (const hour of hourAxis(venues)) {
    let minutes = 0;
    for (const v of venues) {
      minutes += openMinutesInHour(v.openTime, v.closeTime, hour) * v.activeCourts * days;
    }
    capacity.set(hour, minutes);
  }
  return capacity;
};

export type OccupancyHour = {
  hour: number;
  label: string; // "18:00"
  bookedMinutes: number; // phút đã đặt (trong giờ mở cửa hiện tại), đã kẹp ≤ capacityMinutes
  capacityMinutes: number;
  rate: number | null; // % số nguyên ≤ 100; null = "Đóng cửa" (không cụm nào mở – TL-6)
};

export type OccupancyTotal = {
  bookedMinutes: number;
  capacityMinutes: number;
  rate: number | null;
};

// Làm tròn nửa lên trên số nguyên phút (Q-QA-04): tử, mẫu đều ≥ 0 nên Math.round đúng nửa lên
// (74,5 → 75; 0 < x < 0,5 → 0; 99,5 ≤ x < 100 → 100). Không có "dưới 1%". `booked` đã kẹp ≤ capacity.
const percentOf = (booked: number, capacity: number): number | null =>
  capacity === 0 ? null : Math.round((booked * 100) / capacity);

// Ghép kết quả SQL (phút đã đặt theo khung) với trục và sức chứa. Khung SQL không trả → 0 phút.
// Mỗi khung kẹp bookedMinutes ≤ capacityMinutes (dữ liệu lỗi: hai đơn chồng nhau) nên rate ≤ 100 và
// tổng = Σ bookedMinutes ÷ Σ capacityMinutes khớp đúng các cột trả về (review admin-dashboard).
export const buildOccupancy = (
  axis: readonly number[],
  capacity: ReadonlyMap<number, number>,
  booked: ReadonlyMap<number, number>,
): { hours: OccupancyHour[]; total: OccupancyTotal } => {
  let totalBooked = 0;
  let totalCapacity = 0;
  const hours = [...axis]
    .sort((a, b) => a - b)
    .map((hour) => {
      const cap = capacity.get(hour) ?? 0;
      const used = Math.min(booked.get(hour) ?? 0, cap);
      totalBooked += used;
      totalCapacity += cap;
      return {
        hour,
        label: minutesToHhmm(hour * HOUR_MINUTES),
        bookedMinutes: used,
        capacityMinutes: cap,
        rate: percentOf(used, cap),
      };
    });
  return {
    hours,
    total: {
      bookedMinutes: totalBooked,
      capacityMinutes: totalCapacity,
      rate: percentOf(totalBooked, totalCapacity),
    },
  };
};
