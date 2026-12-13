// Định dạng kiểu Việt Nam phía API, dùng cho nội dung email (design email 3, BR-06).
// CHÉP CÓ KIỂM từ web/src/lib/format.ts (hai gói riêng: tsconfig / build khác nhau nên không dùng
// chung file). Test parity web/src/lib/format.parity.test.ts (FE-1) gọi cả hai bản trên cùng dữ liệu:
// sửa một bên thì sửa bên kia. Giờ luôn theo Asia/Ho_Chi_Minh, không phụ thuộc múi giờ của máy chạy
// API. Node có ICU đầy đủ (mặc định từ Node 13) nên Intl vi-VN cho cùng kết quả với trình duyệt.

export const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Ký tự hiển thị khi giá trị không hợp lệ (giống web). */
export const EMPTY_VALUE = "—";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

const INTEGER_STRING = /^-?\d+$/;

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: VN_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Tiền: số, chuỗi Decimal ("270000", "90000.00") hoặc đối tượng có toString() (Prisma.Decimal). */
export type MoneyInput = number | string | { toString(): string };

/** Thời điểm: Date, chuỗi ISO (UTC) hoặc epoch milliseconds. */
export type DateInput = Date | string | number;

/** 270000 → "270.000 ₫" (khoảng trắng trước ₫ là U+00A0, giống formatVnd của web). */
export function formatVnd(amount: MoneyInput): string {
  const raw = typeof amount === "number" ? amount : amount.toString();
  if (typeof raw === "string" && raw.trim() === "") return EMPTY_VALUE;
  // Chuỗi số nguyên (tổng doanh thu, admin-dashboard BR-04; Prisma.Decimal số nguyên) định dạng qua
  // BigInt như web: tổng vượt Number.MAX_SAFE_INTEGER vẫn đúng từng chữ số, "-0" → "0 ₫".
  if (typeof raw === "string" && INTEGER_STRING.test(raw.trim())) {
    return vndFormatter.format(BigInt(raw.trim()));
  }
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(value)) return EMPTY_VALUE;
  return vndFormatter.format(value);
}

type VnParts = { day: string; month: string; year: string; hour: string; minute: string };

function toDate(input: DateInput): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Từng phần theo giờ Việt Nam rồi tự ghép (không phụ thuộc dấu phân cách của từng ngôn ngữ)
function vnParts(date: Date): VnParts {
  const parts: Partial<VnParts> = {};
  for (const part of dateTimeFormatter.formatToParts(date)) {
    if (
      part.type === "day" ||
      part.type === "month" ||
      part.type === "year" ||
      part.type === "hour" ||
      part.type === "minute"
    ) {
      parts[part.type] = part.value;
    }
  }
  return {
    day: parts.day ?? "",
    month: parts.month ?? "",
    year: parts.year ?? "",
    hour: parts.hour ?? "",
    minute: parts.minute ?? "",
  };
}

/** Thời điểm → ngày Việt Nam "yyyy-MM-dd" (chỉ phía API: để tính thứ theo lịch VN). */
export function vnDateString(input: DateInput): string {
  const date = toDate(input);
  if (!date) return "";
  const { day, month, year } = vnParts(date);
  return `${year}-${month}-${day}`;
}

/** "2026-11-27T11:00:00Z" → "27/11/2026" (dd/MM/yyyy, giờ Việt Nam). */
export function formatDate(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year } = vnParts(date);
  return `${day}/${month}/${year}`;
}

const WEEKDAY_FULL = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const DATE_STRING = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * "Thứ Bảy 28/11/2026". Nhận ngày VN "yyyy-MM-dd" (giống web) HOẶC một thời điểm (Date / ISO):
 * thời điểm được đổi sang ngày theo giờ VN trước rồi mới tính thứ, nên 17:30Z 28/11 → "Chủ nhật
 * 29/11/2026". Chủ nhật viết "Chủ nhật" như web (booking Q-QA-01). Sai → "—".
 * Chuỗi không có phần giờ ("T") phải đúng "yyyy-MM-dd": "2026-1-5" → "—" như web, không qua
 * new Date (V8 đọc dạng đó theo múi giờ máy, kết quả đổi theo TZ – lệch tìm ra ở FE-1).
 */
export function formatWeekdayDate(input: DateInput, separator = " "): string {
  const dateOnly = typeof input === "string" && !input.includes("T");
  const date = dateOnly ? input : vnDateString(input);
  const match = DATE_STRING.exec(date);
  if (!match) return EMPTY_VALUE;
  const [, year, month, day] = match;
  const utc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (utc.getUTCDate() !== Number(day)) return EMPTY_VALUE;
  return `${WEEKDAY_FULL[utc.getUTCDay()]}${separator}${day}/${month}/${year}`;
}

/** 0 = Chủ nhật … 6 = Thứ Bảy: 2 → "Thứ Ba". Sai → "—". */
export function formatWeekday(dayOfWeek: number): string {
  return WEEKDAY_FULL[dayOfWeek] ?? EMPTY_VALUE;
}

/** (2, "18:00", "19:30") → "Thứ Ba hằng tuần, 18:00 – 19:30". */
export function formatRecurrence(dayOfWeek: number, startTime: string, endTime: string): string {
  return `${formatWeekday(dayOfWeek)} hằng tuần, ${startTime} – ${endTime}`;
}

/**
 * Dải giờ của một đơn theo giờ Việt Nam: "18:00 – 19:30". Giờ kết thúc rơi đúng 00:00 của ngày
 * sau → "24:00" ("23:00 – 24:00", ADR-0004).
 */
export function formatTimeRange(startAt: DateInput, endAt: DateInput): string {
  const start = toDate(startAt);
  const end = toDate(endAt);
  if (!start || !end) return EMPTY_VALUE;
  const s = vnParts(start);
  const e = vnParts(end);
  const sameDay = s.day === e.day && s.month === e.month && s.year === e.year;
  const endText =
    !sameDay && e.hour === "00" && e.minute === "00" ? "24:00" : `${e.hour}:${e.minute}`;
  return `${s.hour}:${s.minute} – ${endText}`;
}

/** Thời điểm → "18:00 27/11/2026" (giờ trước ngày, giờ Việt Nam): hạn huỷ, "Huỷ lúc …". */
export function formatDateTimeVn(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year, hour, minute } = vnParts(date);
  return `${hour}:${minute} ${day}/${month}/${year}`;
}

/** Thời điểm → "27/11/2026 18:00" (ngày trước giờ, dd/MM/yyyy HH:mm, giờ Việt Nam). */
export function formatDateTimeDateFirst(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year, hour, minute } = vnParts(date);
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

/** Ngày giờ một buổi: "Thứ Bảy 28/11/2026, 18:00 – 19:30" (chỉ phía API, ghép từ hai hàm trên). */
export function formatSlot(startAt: DateInput, endAt: DateInput): string {
  return `${formatWeekdayDate(startAt)}, ${formatTimeRange(startAt, endAt)}`;
}
