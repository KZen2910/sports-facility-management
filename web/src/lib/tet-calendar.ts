// Bảng ngày Tết Nguyên đán (tet-theme, ADR-0036). Phần thuần, KHÔNG import gì: nằm trong bundle chung
// (lib/seasonal-theme.ts) và được script `<head>` (lib/season-init.ts) nhúng dạng rút gọn.
//
// Ngày theo LỊCH VIỆT NAM (UTC+7), không theo lịch Trung Quốc: năm 2030 mùng 1 là 02/02 ở Việt Nam nhưng
// 03/02 ở Trung Quốc. Đừng "sửa" bảng theo lịch Trung Quốc; tet-calendar.test.ts đối chiếu từng dòng với
// thuật toán Hồ Ngọc Đức ở múi giờ 7 và khẳng định 2030 lệch.
//
// CÁCH CẬP NHẬT (BA-8) khi test báo "bảng còn < 2 năm":
//   1. Chạy thuật toán chuyển âm lịch của Hồ Ngọc Đức (https://www.informatik.uni-leipzig.de/~duc/amlich/)
//      hoặc dùng lịch vạn niên Việt Nam đã xuất bản; lấy ngày dương của 23 tháng Chạp năm trước và mùng 1
//      tháng Giêng, múi giờ 7.
//   2. Thêm dòng vào TET_CALENDAR (năm tăng dần, ngày dạng YYYYMMDD). Không sửa dòng cũ.
//   3. Chạy `npm test -- tet-calendar`: test đối chiếu thuật toán phải xanh.

/** Ngày dạng số YYYYMMDD (so sánh được bằng toán tử số học). */
export type DateKey = number;

export type TetEntry = {
  /** Năm dương của mùng 1. */
  year: number;
  /** Can chi, vd "Đinh Mùi". */
  name: string;
  /** Con giáp. */
  animal: string;
  /** Ngày dương của 23 tháng Chạp năm trước (ngày đầu khoảng hiện). */
  chap23: DateKey;
  /** Ngày dương của mùng 1 tháng Giêng. */
  day1: DateKey;
};

export const TET_CALENDAR: readonly TetEntry[] = [
  { year: 2027, name: "Đinh Mùi", animal: "Dê", chap23: 20270130, day1: 20270206 },
  { year: 2028, name: "Mậu Thân", animal: "Khỉ", chap23: 20280119, day1: 20280126 },
  { year: 2029, name: "Kỷ Dậu", animal: "Gà", chap23: 20290206, day1: 20290213 },
  { year: 2030, name: "Canh Tuất", animal: "Chó", chap23: 20300126, day1: 20300202 },
  { year: 2031, name: "Tân Hợi", animal: "Lợn", chap23: 20310116, day1: 20310123 },
  { year: 2032, name: "Nhâm Tý", animal: "Chuột", chap23: 20320204, day1: 20320211 },
  { year: 2033, name: "Quý Sửu", animal: "Trâu", chap23: 20330123, day1: 20330131 },
  { year: 2034, name: "Giáp Dần", animal: "Hổ", chap23: 20340211, day1: 20340219 },
  { year: 2035, name: "Ất Mão", animal: "Mèo", chap23: 20350131, day1: 20350208 },
  { year: 2036, name: "Bính Thìn", animal: "Rồng", chap23: 20360120, day1: 20360128 },
];

/** Năm có bộ hình con giáp riêng → mã gắn vào `data-season-zodiac`. Năm khác dùng lớp Tết chung. */
export const TET_ART_YEARS: Readonly<Record<number, string>> = { 2027: "dinh-mui" };

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Ngày hôm nay theo giờ Việt Nam (không phụ thuộc múi giờ máy), dạng YYYYMMDD. */
export function vnDateKey(now: Date): DateKey {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return vn.getUTCFullYear() * 10000 + (vn.getUTCMonth() + 1) * 100 + vn.getUTCDate();
}

/** Ngày dạng YYYYMMDD cộng thêm `days` ngày (lịch dương, không phụ thuộc múi giờ). */
function addDays(key: DateKey, days: number): DateKey {
  const date = new Date(
    Date.UTC(Math.floor(key / 10000), Math.floor((key % 10000) / 100) - 1, key % 100),
  );
  date.setUTCDate(date.getUTCDate() + days);
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

/** Khoảng hiện: 00:00 ngày 23 tháng Chạp → hết ngày mùng 7 (mùng 1 + 6), tính cả hai đầu. */
export function tetWindowOf(entry: TetEntry): { start: DateKey; end: DateKey } {
  return { start: entry.chap23, end: addDays(entry.day1, 6) };
}

/** Dòng đầu tiên mà mùng 7 chưa qua (đang trong Tết hoặc Tết sắp tới), hoặc undefined khi bảng đã hết. */
export function currentOrNextTet(now: Date): TetEntry | undefined {
  const today = vnDateKey(now);
  return TET_CALENDAR.find((entry) => tetWindowOf(entry).end >= today);
}

/** Hôm nay (giờ VN) có nằm trong khoảng hiện Tết không. */
export function inTetWindow(now: Date): boolean {
  const today = vnDateKey(now);
  return TET_CALENDAR.some((entry) => {
    const { start, end } = tetWindowOf(entry);
    return today >= start && today <= end;
  });
}

/** Mã bộ hình con giáp của Tết đang / sắp tới, hoặc undefined (năm không có bộ hình → lớp chung). */
export function tetZodiacKey(now: Date): string | undefined {
  const entry = currentOrNextTet(now);
  return entry ? TET_ART_YEARS[entry.year] : undefined;
}

/** Số năm Tết còn lại trong bảng (kể cả Tết đang diễn ra). Test báo đỏ khi < 2. */
export function tetTableRunway(now: Date): number {
  const today = vnDateKey(now);
  return TET_CALENDAR.filter((entry) => tetWindowOf(entry).end >= today).length;
}

/** Bảng rút gọn `[[bắt đầu, kết thúc], …]` cho script `<head>` (sinh từ TET_CALENDAR, không chép tay). */
export function tetWindowsCompact(): [DateKey, DateKey][] {
  return TET_CALENDAR.map((entry) => {
    const { start, end } = tetWindowOf(entry);
    return [start, end];
  });
}

/** `{ năm Tết: mã bộ hình }` cho script `<head>`. */
export const tetArtCompact = (): Record<number, string> => ({ ...TET_ART_YEARS });
