import { addDaysToDateString, vnDateRange, weekStartOf } from "../../utils/time";

// Hàm ngày thuần của trang tổng quan (design admin-dashboard 2.2). Không đọc DB, không phụ thuộc TZ
// của máy chạy: ngày là chuỗi "yyyy-MM-dd" theo lịch VN, mọi phép tính qua Date.UTC / getUTC*
// (utils/time). weekStartOf / vnDateRange dùng chung với admin-bookings (utils/time).

export type PeriodKey = "today" | "week" | "month";

export type RevenuePeriod<K extends PeriodKey = PeriodKey> = {
  key: K;
  from: string; // ngày VN đầu kỳ (tính cả)
  to: string; // ngày VN cuối kỳ (tính cả)
  prevFrom: string;
  prevTo: string;
};

const pad2 = (n: number) => String(n).padStart(2, "0");

// "yyyy-MM-dd" → { y, m } (m 1..12). Chuỗi đã được tạo bởi code (không phải dữ liệu người dùng).
const yearMonthOf = (date: string): { y: number; m: number } => ({
  y: Number(date.slice(0, 4)),
  m: Number(date.slice(5, 7)),
});

// Ngày 1 của tháng chứa `date`: "2026-11-26" → "2026-11-01"
export const monthStartOf = (date: string): string => `${date.slice(0, 7)}-01`;

// Cộng n tháng lịch vào ngày 1 của tháng: ("2027-01-01", -1) → "2026-12-01". Tính trên số tháng
// tuyệt đối nên không bao giờ "tràn" ngày (luôn là ngày 1).
export const addMonthsToMonthStart = (monthStart: string, n: number): string => {
  const { y, m } = yearMonthOf(monthStart);
  const total = y * 12 + (m - 1) + n;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return `${String(year).padStart(4, "0")}-${pad2(month)}-01`;
};

// Ngày cuối của tháng: ngày 1 tháng sau − 1 ngày (đúng năm nhuận): "2028-02-01" → "2028-02-29"
export const lastDayOfMonth = (monthStart: string): string =>
  addDaysToDateString(addMonthsToMonthStart(monthStartOf(monthStart), 1), -1);

// Đúng 3 kỳ theo thứ tự hiển thị: kiểu tuple nên nơi gọi tách [today, week, month] không cần kiểm
// undefined (review admin-dashboard).
export type RevenuePeriods = readonly [
  RevenuePeriod<"today">,
  RevenuePeriod<"week">,
  RevenuePeriod<"month">,
];

// 3 kỳ của thẻ doanh thu (design 2.2) từ ngày VN hôm nay [Q2, Q3]:
//   today: hôm nay / hôm qua; week: Thứ Hai – Chủ Nhật chứa hôm nay / tuần trước;
//   month: trọn tháng lịch / trọn tháng trước (dù khác số ngày).
export const revenuePeriods = (today: string): RevenuePeriods => {
  const weekFrom = weekStartOf(today);
  const monthFrom = monthStartOf(today);
  const prevMonthFrom = addMonthsToMonthStart(monthFrom, -1);
  return [
    {
      key: "today",
      from: today,
      to: today,
      prevFrom: addDaysToDateString(today, -1),
      prevTo: addDaysToDateString(today, -1),
    },
    {
      key: "week",
      from: weekFrom,
      to: addDaysToDateString(weekFrom, 6),
      prevFrom: addDaysToDateString(weekFrom, -7),
      prevTo: addDaysToDateString(weekFrom, -1),
    },
    {
      key: "month",
      from: monthFrom,
      to: lastDayOfMonth(monthFrom),
      prevFrom: prevMonthFrom,
      prevTo: lastDayOfMonth(prevMonthFrom),
    },
  ];
};

// Khoảng quét của câu doanh thu: [00:00 VN ngày nhỏ nhất, 00:00 VN (ngày lớn nhất + 1)) của cả 6 kỳ.
// So chuỗi "yyyy-MM-dd" đúng thứ tự thời gian. Tuần vắt sang tháng sau (30/11 – 06/12) → max(to) là
// cuối tuần, không phải cuối tháng (TC-007).
export const scanRange = (periods: readonly RevenuePeriod[]): { gte: Date; lt: Date } => {
  const starts = periods.flatMap((p) => [p.from, p.prevFrom]).sort();
  const ends = periods.flatMap((p) => [p.to, p.prevTo]).sort();
  return vnDateRange(starts[0] ?? "", ends[ends.length - 1] ?? "");
};

// Khoảng lấp đầy (BR-07): range ngày gần nhất tính tới hết hôm nay
export const occupancyRange = (today: string, range: number): { from: string; to: string } => ({
  from: addDaysToDateString(today, -(range - 1)),
  to: today,
});

// Danh sách ngày VN liên tiếp [from, to] (tính cả hai đầu), tăng dần: ("2026-11-29", "2026-12-01") →
// ["2026-11-29", "2026-11-30", "2026-12-01"]. from > to → []. Dùng cho series doanh thu theo ngày.
export const dateList = (from: string, to: string): string[] => {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDaysToDateString(d, 1)) days.push(d);
  return days;
};

// Các ngày của `series` mỗi kỳ (ui-polish đợt 2): today → 7 ngày gần nhất tới hôm nay, week / month →
// from…to của kỳ.
export const seriesDates = (p: RevenuePeriod): string[] =>
  p.key === "today" ? dateList(addDaysToDateString(p.to, -6), p.to) : dateList(p.from, p.to);

// Khoảng quét của câu series: [min ngày đầu, max ngày cuối] của 3 kỳ (không tính kỳ trước)
export const seriesRange = (periods: readonly RevenuePeriod[]): { gte: Date; lt: Date } => {
  const all = periods.flatMap(seriesDates).sort();
  return vnDateRange(all[0] ?? "", all[all.length - 1] ?? "");
};
