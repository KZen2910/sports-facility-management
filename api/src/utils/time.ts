// Tiện ích thời gian dùng chung.
// Quy ước: DB lưu UTC; giờ mở cửa và bảng giá lưu theo giờ Việt Nam ("HH:mm").

const VN_OFFSET_MINUTES = 7 * 60; // Việt Nam không có giờ mùa hè, luôn UTC+7

export const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// Hai khoảng [aStart, aEnd) và [bStart, bEnd) trùng nhau khi
// cái này bắt đầu trước khi cái kia kết thúc, và kết thúc sau khi cái kia bắt đầu.
// Chạm mép (18:00–19:00 và 19:00–20:00) KHÔNG tính là trùng.
// Dùng chung cho đơn đặt sân (Date) và khung giá (số phút trong ngày, design pricing 2.11).
// Hai overload: cả 4 tham số cùng là số hoặc cùng là Date; trộn số với Date là lỗi biên dịch.
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean;
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean;
export function overlaps(
  aStart: number | Date,
  aEnd: number | Date,
  bStart: number | Date,
  bEnd: number | Date,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

// Đổi thời điểm UTC sang thứ trong tuần và phút trong ngày theo giờ Việt Nam.
export const toVietnamParts = (date: Date): { dayOfWeek: number; minuteOfDay: number } => {
  const vn = new Date(date.getTime() + VN_OFFSET_MINUTES * MINUTE_MS);
  return {
    dayOfWeek: vn.getUTCDay(),
    minuteOfDay: vn.getUTCHours() * 60 + vn.getUTCMinutes(),
  };
};

export const MINUTES_PER_DAY = 24 * 60;

// "17:30" → 1050. "24:00" → 1440 là mốc cuối ngày (ADR-0004): mọi khung giờ hiểu là nửa mở
// [start, end) theo phút 0–1440, nên chỉ mốc kết thúc mới có thể là "24:00".
export const hhmmToMinutes = (hhmm: string): number => {
  if (hhmm === "24:00") return MINUTES_PER_DAY;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) throw new Error(`Giờ không đúng định dạng HH:mm: ${hhmm}`);
  return Number(match[1]) * 60 + Number(match[2]);
};

// 1440 → "24:00", 1050 → "17:30". Nghịch đảo của hhmmToMinutes (cùng quy ước "24:00" – ADR-0004).
export const minutesToHhmm = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

export const diffMinutes = (start: Date, end: Date): number =>
  Math.round((end.getTime() - start.getTime()) / MINUTE_MS);

// ----- Ngày theo lịch Việt Nam dạng chuỗi "yyyy-MM-dd" (design venue-browse 2.1) -----
// Mọi phép tính dùng Date.UTC / getUTC*, không phụ thuộc múi giờ của máy chạy (TZ).

const VN_OFFSET_MS = VN_OFFSET_MINUTES * MINUTE_MS;
const DATE_STRING_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const parseDateString = (date: string): { y: number; m: number; d: number } => {
  const match = DATE_STRING_PATTERN.exec(date);
  if (!match) throw new Error(`Ngày không đúng định dạng yyyy-MM-dd: ${date}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
};

// Date.UTC hiểu năm 0–99 là 1900–1999; đặt lại năm để khứ hồi đúng với mọi năm 4 chữ số.
const utcMidnight = (y: number, m: number, d: number): Date => {
  const date = new Date(Date.UTC(2000, m - 1, d));
  date.setUTCFullYear(y);
  return date;
};

// 2026-11-11T17:10:00Z (00:10 giờ VN ngày 12/11) → "2026-11-12".
export const vietnamDateString = (at: Date): string =>
  new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

// ("2026-11-25", 13) → "2026-12-08". Số âm lùi ngày.
export const addDaysToDateString = (date: string, days: number): string => {
  const { y, m, d } = parseDateString(date);
  const result = utcMidnight(y, m, d);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
};

// 00:00 giờ VN của ngày đó, dạng UTC: "2026-11-12" → 2026-11-11T17:00:00.000Z.
export const vietnamDayStartUtc = (date: string): Date => {
  const { y, m, d } = parseDateString(date);
  return new Date(utcMidnight(y, m, d).getTime() - VN_OFFSET_MS);
};

// 0 = Chủ nhật … 6 = Thứ 7 (cùng quy ước với price_rules.day_of_week).
export const dayOfWeekOfDateString = (date: string): number => {
  const { y, m, d } = parseDateString(date);
  return utcMidnight(y, m, d).getUTCDay();
};

// [00:00 VN from, 00:00 VN (to + 1)) dạng UTC – khoảng ngày VN tính cả hai đầu (admin-bookings BR-03)
export const vnDateRange = (from: string, to: string): { gte: Date; lt: Date } => ({
  gte: vietnamDayStartUtc(from),
  lt: vietnamDayStartUtc(addDaysToDateString(to, 1)),
});

// Thứ Hai VN của tuần chứa `date` (admin-bookings Q13): Thứ Hai → chính nó, Chủ Nhật → lùi 6 ngày
export const weekStartOf = (date: string): string =>
  addDaysToDateString(date, -((dayOfWeekOfDateString(date) + 6) % 7));

// Cột kiểu DATE (ví dụ recurring_bookings.start_date) lưu NỬA ĐÊM UTC của ngày VN:
// "2026-11-17" → 2026-11-17T00:00:00.000Z. KHÔNG dùng vietnamDayStartUtc (17:00 UTC hôm trước) –
// MySQL cắt phần giờ thành ngày hôm trước (design recurring-booking 2.2).
export const toDbDate = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
export const fromDbDate = (d: Date): string => d.toISOString().slice(0, 10);

// "Buổi k/n" của chuỗi hằng tuần: số tuần từ ngày bắt đầu tới ngày VN của startAt, + 1. Hai ngày
// "yyyy-MM-dd" đều đổi về nửa đêm UTC nên hiệu luôn là bội số nguyên của 24 giờ.
export const sessionIndex = (startDate: string, startAt: Date): number => {
  const days = Math.round(
    (toDbDate(vietnamDateString(startAt)).getTime() - toDbDate(startDate).getTime()) / DAY_MS,
  );
  return Math.floor(days / 7) + 1;
};

// Đúng định dạng và là ngày có thật:"2026-02-30", "2026-13-01" → false; "2028-02-29" → true.
export const isRealDateString = (date: string): boolean => {
  const match = DATE_STRING_PATTERN.exec(date);
  if (!match) return false;
  const { y, m, d } = parseDateString(date);
  const back = utcMidnight(y, m, d);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d;
};
