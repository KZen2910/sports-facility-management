import { BookingStatus } from "../../generated/prisma/enums";
import {
  addDaysToDateString,
  diffMinutes,
  overlaps,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../../utils/time";
import { minutesToHhmm } from "../pricing/pricing.calc";

// Hàm thuần của đặt định kỳ (design recurring-booking 2.2). Không đụng DB, không phụ thuộc TZ của
// máy chạy: mọi phép tính ngày đi qua các hàm ngày VN của utils/time (chỉ Date.UTC / getUTC*).

const MINUTE_MS = 60_000;

// Một buổi của chuỗi: index 1..weeks, date = ngày VN "yyyy-MM-dd"
export type Occurrence = { index: number; date: string; startAt: Date; endAt: Date };

// Buổi k (k = 0..weeks−1) = CÙNG thứ, CÙNG giờ VN với buổi đầu, cách k × 7 ngày TRÊN LỊCH VN [TL-8]:
//   date_k    = ngày VN của buổi đầu + 7k ngày   (addDaysToDateString – phép cộng ngày dương lịch)
//   startAt_k = 00:00 VN của date_k + phút-trong-ngày của buổi đầu
//   endAt_k   = startAt_k + thời lượng buổi đầu
// Không cộng 7 × 24 giờ và không dùng setDate / getDate theo giờ máy: VN không có giờ mùa hè nên
// hôm nay kết quả như nhau, nhưng code nói đúng quy tắc "cùng thứ, cùng giờ VN" và không lệch 1 giờ
// nếu máy chạy ở múi giờ có giờ mùa hè (test TZ=America/New_York qua 14/03/2027).
export const buildOccurrences = (startAt: Date, endAt: Date, weeks: number): Occurrence[] => {
  const date0 = vietnamDateString(startAt);
  const minuteOfDay = toVietnamParts(startAt).minuteOfDay;
  const duration = diffMinutes(startAt, endAt);
  return Array.from({ length: weeks }, (_, k) => {
    const date = addDaysToDateString(date0, 7 * k);
    const start = new Date(vietnamDayStartUtc(date).getTime() + minuteOfDay * MINUTE_MS);
    return {
      index: k + 1,
      date,
      startAt: start,
      endAt: new Date(start.getTime() + duration * MINUTE_MS),
    };
  });
};

export type SeriesShape = {
  dayOfWeek: number; // 0 = Chủ nhật … 6 = Thứ Bảy, giờ VN
  startTime: string; // "HH:mm" giờ VN
  endTime: string; // "HH:mm" giờ VN, buổi kết thúc lúc nửa đêm là "24:00" (ADR-0004)
  startDate: string; // ngày VN của buổi đầu
};

// Hình dạng chuỗi lưu vào recurring_bookings – suy ra từ buổi đầu, không nhận từ request [Q16].
// Cùng cách viết "24:00" với bảng giá (minutesToHhmm của pricing.calc).
export const seriesShape = (startAt: Date, endAt: Date): SeriesShape => {
  const { dayOfWeek, minuteOfDay } = toVietnamParts(startAt);
  return {
    dayOfWeek,
    startTime: minutesToHhmm(minuteOfDay),
    endTime: minutesToHhmm(minuteOfDay + diffMinutes(startAt, endAt)),
    startDate: vietnamDateString(startAt),
  };
};

// Cột start_date (DATE) lưu NỬA ĐÊM UTC của ngày VN: "2026-11-17" → 2026-11-17T00:00:00.000Z.
// KHÔNG dùng vietnamDayStartUtc (17:00 UTC hôm trước) – MySQL cắt phần giờ thành ngày hôm trước.
export const toDbDate = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
export const fromDbDate = (d: Date): string => d.toISOString().slice(0, 10);

const DAY_MS = 24 * 60 * MINUTE_MS;

// "Buổi k/n": số tuần từ ngày bắt đầu tới ngày VN của startAt, + 1. Hai ngày "yyyy-MM-dd" đều đổi
// về nửa đêm UTC nên hiệu luôn là bội số nguyên của 24 giờ.
export const sessionIndex = (startDate: string, startAt: Date): number => {
  const days = Math.round(
    (toDbDate(vietnamDateString(startAt)).getTime() - toDbDate(startDate).getTime()) / DAY_MS,
  );
  return Math.floor(days / 7) + 1;
};

// Dòng đơn giữ chỗ đọc từ câu tìm trùng (booking.overlap.ts)
export type Clash = {
  id: number;
  userId: number;
  startAt: Date;
  endAt: Date;
  recurringId: number | null;
};

// Lọc trong bộ nhớ các dòng của khoảng bao: buổi index → các dòng trùng buổi đó (overlaps, chạm mép
// không tính). Dòng của ngày khác trong khoảng bao (ví dụ Thứ Tư) không trùng buổi nào → bị bỏ.
// Đầu vào chỉ có đơn giữ chỗ (câu SQL đã lọc CANCELLED).
export const findConflicts = (occurrences: Occurrence[], rows: Clash[]): Map<number, Clash[]> => {
  const result = new Map<number, Clash[]>();
  for (const occ of occurrences) {
    const hits = rows.filter((r) => overlaps(occ.startAt, occ.endAt, r.startAt, r.endAt));
    if (hits.length > 0) result.set(occ.index, hits);
  }
  return result;
};

// Ngày VN của các buổi bị trùng, tăng dần, không lặp (details.conflictDates, TL-4)
export const conflictDatesOf = (
  occurrences: Occurrence[],
  conflicts: Map<number, Clash[]>,
): string[] => occurrences.filter((o) => conflicts.has(o.index)).map((o) => o.date);

// Chuỗi đã lưu, đủ để so với chuỗi đang đặt (BR-09)
export type StoredSeries = SeriesShape & {
  id: number;
  userId: number;
  courtId: number;
  weeks: number;
};

// BR-09, design 2.4 bước 8: yêu cầu là "gửi lại" khi MỌI dòng trùng thuộc CÙNG một chuỗi R của
// chính khách, và R có cùng sân, thứ, giờ, ngày bắt đầu, số tuần. R đã bị huỷ lẻ vài buổi vẫn tính
// [TL-6]. Trùng đơn lẻ / chuỗi khác của chính khách / bất kỳ đơn nào của người khác → false.
export const isSameSeriesResubmit = (
  clashes: Clash[],
  userId: number,
  series: StoredSeries | null,
  wanted: SeriesShape & { courtId: number; weeks: number },
): boolean => {
  if (clashes.length === 0 || series === null) return false;
  const allOfSeries = clashes.every((c) => c.recurringId === series.id && c.userId === userId);
  return (
    allOfSeries &&
    series.userId === userId &&
    series.courtId === wanted.courtId &&
    series.dayOfWeek === wanted.dayOfWeek &&
    series.startTime === wanted.startTime &&
    series.endTime === wanted.endTime &&
    series.startDate === wanted.startDate &&
    series.weeks === wanted.weeks
  );
};

// Mã chuỗi ứng viên cho "gửi lại": recurringId chung của mọi dòng trùng (null nếu không chung)
export const commonRecurringId = (clashes: Clash[]): number | null => {
  const first = clashes[0]?.recurringId ?? null;
  if (first === null) return null;
  return clashes.every((c) => c.recurringId === first) ? first : null;
};

export type SeriesStatus = "ACTIVE" | "CANCELLED" | "ENDED";

// BR-08 [Q11]: trạng thái chuỗi suy ra từ các buổi, không lưu cột.
//   ACTIVE    – còn ≥ 1 buổi chưa huỷ có giờ kết thúc > now (gồm buổi đang diễn ra, Q-QA-01)
//   CANCELLED – mọi buổi CANCELLED
//   ENDED     – còn lại
// Cùng định nghĩa với phép đếm "chuỗi đang hoạt động" của POST (recurring.service, bước 8b).
export const seriesStatus = (
  sessions: { status: BookingStatus; endAt: Date }[],
  now: Date,
): SeriesStatus => {
  const live = sessions.filter((s) => s.status !== BookingStatus.CANCELLED);
  if (live.length === 0) return "CANCELLED";
  return live.some((s) => s.endAt.getTime() > now.getTime()) ? "ACTIVE" : "ENDED";
};
