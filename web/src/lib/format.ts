// Định dạng kiểu Việt Nam, dùng chung cho mọi component (CLAUDE.md, mục Quy tắc frontend).
// Giờ luôn hiển thị theo Asia/Ho_Chi_Minh, không phụ thuộc múi giờ của máy đang chạy
// (máy chủ Vercel chạy UTC, trình duyệt của khách có thể ở nước ngoài).

export const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Ký tự hiển thị khi giá trị không hợp lệ (thay vì "NaN ₫" hay "Invalid Date"). */
export const EMPTY_VALUE = "—";

// Tạo một lần rồi dùng lại: khởi tạo Intl.*Format khá tốn.
const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: VN_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Tiền từ API là chuỗi Decimal ("120000" hoặc "120000.00") hoặc số. */
export type MoneyInput = number | string;

/** Thời điểm: Date, chuỗi ISO từ API (UTC) hoặc epoch milliseconds. */
export type DateInput = Date | string | number;

/** 120000 → "120.000 ₫" (khoảng trắng trước ₫ là khoảng trắng không ngắt dòng U+00A0). */
export function formatVnd(amount: MoneyInput): string {
  if (typeof amount === "string" && amount.trim() === "") return EMPTY_VALUE;
  const value = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(value)) return EMPTY_VALUE;
  return vndFormatter.format(value);
}

type VnParts = { day: string; month: string; year: string; hour: string; minute: string };

function toDate(input: DateInput): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Lấy từng phần (ngày, tháng, năm, giờ, phút) theo giờ Việt Nam rồi tự ghép,
// để kết quả không phụ thuộc cách mỗi ngôn ngữ đặt dấu phân cách.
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

/** "2026-11-09T17:30:00Z" → "10/11/2026" (dd/MM/yyyy, giờ Việt Nam). */
export function formatDate(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year } = vnParts(date);
  return `${day}/${month}/${year}`;
}

/** "2026-11-09T11:30:00Z" → "18:30" (24 giờ, giờ Việt Nam). */
export function formatTime(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { hour, minute } = vnParts(date);
  return `${hour}:${minute}`;
}

/** "2026-11-09T11:30:00Z" → "09/11/2026 18:30" (dd/MM/yyyy HH:mm, giờ Việt Nam). */
export function formatDateTime(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year, hour, minute } = vnParts(date);
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

/**
 * Giờ mở cửa của cụm sân (chuỗi "HH:mm" giờ Việt Nam từ API): ("06:00", "24:00") → "06:00 – 24:00".
 * Giữ nguyên "24:00" (cuối ngày, ADR-0004), không đổi thành "00:00".
 */
export function formatOpeningHours(open: string, close: string): string {
  return `${open || EMPTY_VALUE} – ${close || EMPTY_VALUE}`;
}

/** Giá mỗi giờ của bảng giá: 300000 / "300000" → "300.000 ₫/giờ" (BR-14, dựa trên formatVnd). */
export function formatPricePerHour(amount: MoneyInput): string {
  const text = formatVnd(amount);
  return text === EMPTY_VALUE ? EMPTY_VALUE : `${text}/giờ`;
}

const integerFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/** Số nguyên có dấu chấm ngăn cách hàng nghìn, không ký hiệu tiền: 300000 → "300.000" (ô nhập giá). */
export function formatInteger(value: number): string {
  return Number.isFinite(value) ? integerFormatter.format(value) : "";
}

const DATE_STRING = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Ngày dạng chuỗi "yyyy-MM-dd" (đã là ngày Việt Nam, từ API) → "dd/MM/yyyy". Tách chuỗi, không qua
 * Date để khỏi lệch múi giờ (design venue-browse 4.3). Sai định dạng → "—".
 */
export function formatDateString(date: string): string {
  const match = DATE_STRING.exec(date);
  if (!match) return EMPTY_VALUE;
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

/** Ngày dạng chuỗi "yyyy-MM-dd" (ngày Việt Nam) → "dd/MM" (dải ngày, ô chọn ngày). Sai định dạng → "—". */
export function formatDayMonthString(date: string): string {
  const match = DATE_STRING.exec(date);
  if (!match) return EMPTY_VALUE;
  const [, , month, day] = match;
  return `${day}/${month}`;
}
