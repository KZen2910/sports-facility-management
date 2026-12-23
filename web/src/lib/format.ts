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

const INTEGER_STRING = /^-?\d+$/;

/** Tiền từ API là chuỗi Decimal ("120000" hoặc "120000.00") hoặc số. */
export type MoneyInput = number | string;

/** Thời điểm: Date, chuỗi ISO từ API (UTC) hoặc epoch milliseconds. */
export type DateInput = Date | string | number;

/** 120000 → "120.000 ₫" (khoảng trắng trước ₫ là khoảng trắng không ngắt dòng U+00A0). */
export function formatVnd(amount: MoneyInput): string {
  if (typeof amount === "string" && amount.trim() === "") return EMPTY_VALUE;
  // Chuỗi số nguyên (tổng doanh thu, admin-dashboard BR-04) định dạng qua BigInt: tổng vượt
  // Number.MAX_SAFE_INTEGER vẫn đúng từng chữ số (Number("99999999999999999") làm tròn sai).
  if (typeof amount === "string" && INTEGER_STRING.test(amount.trim())) {
    return vndFormatter.format(BigInt(amount.trim()));
  }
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
 * Thời điểm → câu tương đối cho danh sách thông báo (notification-center FE-1): dưới 1 phút "Vừa xong",
 * dưới 60 phút "5 phút trước", dưới 24 giờ "3 giờ trước"; từ 24 giờ trở lên "dd/MM/yyyy HH:mm" (giờ Việt
 * Nam). `now` truyền vào để test cố định được; đồng hồ máy lệch (thời điểm ở tương lai) coi là "Vừa xong".
 */
export function formatRelativeTime(input: DateInput, now: DateInput = Date.now()): string {
  const date = toDate(input);
  const current = toDate(now);
  if (!date || !current) return EMPTY_VALUE;
  const minutes = Math.floor((current.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} giờ trước`;
  return formatDateTime(date);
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

// Tạo lười (không new ở mức module): Intl.NumberFormat ở mức module không bị bỏ khi tree-shake nên sẽ
// cộng byte vào mọi trang import format.ts dù không gọi hàm này (ngân sách ui-polish-2 BR-03).
let spokenFormatter: Intl.NumberFormat | undefined;

/** Số tiền để đọc thành tiếng: "120000" → "120.000 đồng". Giá sai dạng → "—". Chuỗi số nguyên qua BigInt. */
export function formatVndSpoken(amount: MoneyInput): string {
  if (typeof amount === "string" && amount.trim() === "") return EMPTY_VALUE;
  let value: bigint | number;
  if (typeof amount === "string" && INTEGER_STRING.test(amount.trim())) {
    value = BigInt(amount.trim());
  } else {
    value = typeof amount === "string" ? Number(amount) : amount;
    if (!Number.isFinite(value)) return EMPTY_VALUE;
  }
  spokenFormatter ??= new Intl.NumberFormat("vi-VN", {
    style: "decimal",
    maximumFractionDigits: 0,
  });
  return `${spokenFormatter.format(value)} đồng`;
}

const hoursFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/**
 * Số phút → số giờ, tối đa 1 chữ số thập phân kiểu Việt Nam (bảng lấp đầy, admin-dashboard 4.5):
 * 630 → "10,5", 840 → "14", 4116 → "68,6". Sai → "—".
 */
export function formatHours(minutes: number): string {
  return Number.isFinite(minutes) ? hoursFormatter.format(minutes / 60) : EMPTY_VALUE;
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

/**
 * Dải ngày "yyyy-MM-dd" (ngày Việt Nam) → "23/11 – 29/11"; vắt năm ghi đủ năm hai đầu:
 * "28/12/2026 – 03/01/2027". Một đầu sai định dạng → "—".
 */
export function formatDateRangeString(from: string, to: string): string {
  const start = DATE_STRING.exec(from);
  const end = DATE_STRING.exec(to);
  if (!start || !end) return EMPTY_VALUE;
  return start[1] === end[1]
    ? `${formatDayMonthString(from)} – ${formatDayMonthString(to)}`
    : `${formatDateString(from)} – ${formatDateString(to)}`;
}

/** Ngày "yyyy-MM-dd" (ngày Việt Nam) → nhãn tháng "MM/yyyy": "2026-11-01" → "11/2026". Sai → "—". */
export function formatMonthString(date: string): string {
  const match = DATE_STRING.exec(date);
  if (!match) return EMPTY_VALUE;
  const [, year, month] = match;
  return `${month}/${year}`;
}

// --- Đặt sân (design booking 4.2) -------------------------------------------------------------

const WEEKDAY_FULL = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

/**
 * Ngày "yyyy-MM-dd" (ngày Việt Nam) → "Thứ Năm 12/11/2026"; Chủ nhật → "Chủ nhật 15/11/2026"
 * (booking Q-QA-01); `separator` ", " → "Thứ Năm, 19/11/2026" (tiêu đề lịch nhân viên). Tính thứ bằng Date.UTC nên không phụ thuộc múi giờ máy. Sai định dạng → "—".
 */
export function formatWeekdayDate(date: string, separator = " "): string {
  const match = DATE_STRING.exec(date);
  if (!match) return EMPTY_VALUE;
  const [, year, month, day] = match;
  const utc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (utc.getUTCDate() !== Number(day)) return EMPTY_VALUE;
  return `${WEEKDAY_FULL[utc.getUTCDay()]}${separator}${day}/${month}/${year}`;
}

/** Thời điểm (ISO UTC) → "Thứ Bảy 12/12/2026" theo ngày Việt Nam (ngày đổi lúc 00:00 giờ VN, không phải UTC). */
export function formatWeekdayDateOf(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { year, month, day } = vnParts(date);
  return formatWeekdayDate(`${year}-${month}-${day}`);
}

/** Các ngày "yyyy-MM-dd" → "Thứ Ba 01/12/2026, Thứ Ba 08/12/2026" (buổi trùng của chuỗi định kỳ). */
export function formatSessionDates(dates: readonly string[]): string {
  return dates.map((date) => formatWeekdayDate(date)).join(", ");
}

/** 0 = Chủ nhật … 6 = Thứ Bảy (như API): 2 → "Thứ Ba". Sai → "—". */
export function formatWeekday(dayOfWeek: number): string {
  return WEEKDAY_FULL[dayOfWeek] ?? EMPTY_VALUE;
}

/** Lịch của chuỗi định kỳ: (2, "18:00", "19:30") → "Thứ Ba hằng tuần, 18:00 – 19:30". */
export function formatRecurrence(dayOfWeek: number, startTime: string, endTime: string): string {
  return `${formatWeekday(dayOfWeek)} hằng tuần, ${startTime} – ${endTime}`;
}

const DAY_MINUTES = 24 * 60;
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Phút trong ngày → "HH:mm"; đúng 1440 → "24:00" (cuối ngày, ADR-0004). */
export function minutesToHhmm(minutes: number): string {
  if (minutes === DAY_MINUTES) return "24:00";
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/** "HH:mm" → phút trong ngày ("24:00" → 1440). Chuỗi đã được kiểm định dạng ở nơi gọi. */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Dải giờ từ giờ bắt đầu "HH:mm" và số phút: ("18:00", 90) → "18:00 – 19:30";
 * ("23:00", 60) → "23:00 – 24:00" (không "00:00", booking Q-QA-02). Sai định dạng → "—".
 */
export function formatRangeFrom(start: string, minutes: number): string {
  const match = HHMM.exec(start);
  if (!match || !Number.isFinite(minutes)) return EMPTY_VALUE;
  const begin = Number(match[1]) * 60 + Number(match[2]);
  return `${start} – ${minutesToHhmm(begin + minutes)}`;
}

/**
 * Dải giờ của một đơn (ISO UTC) theo giờ Việt Nam: "18:00 – 19:30". Khi giờ kết thúc rơi đúng
 * 00:00 của ngày sau ngày bắt đầu → "24:00" ("23:00 – 24:00", booking Q-QA-02).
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

/** Dải giờ gọn, không khoảng trắng quanh gạch (dòng gắn kèm của thẻ việc): "18:00–19:30". */
export function formatTimeRangeCompact(startAt: DateInput, endAt: DateInput): string {
  const text = formatTimeRange(startAt, endAt);
  return text === EMPTY_VALUE ? EMPTY_VALUE : text.replace(" – ", "–");
}

/** Thời điểm (ISO UTC) → "25/11" (dd/MM theo giờ Việt Nam). */
export function formatDayMonth(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month } = vnParts(date);
  return `${day}/${month}`;
}

/** Thời lượng: 60 → "1 giờ", 90 → "1 giờ 30", 240 → "4 giờ", 30 → "30 phút". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return EMPTY_VALUE;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} phút`;
  return rest === 0 ? `${hours} giờ` : `${hours} giờ ${rest}`;
}

/** Thời lượng đầy đủ đơn vị: 90 → "1 giờ 30 phút", 60 → "1 giờ", 30 → "30 phút". */
export function formatDurationLong(minutes: number): string {
  const short = formatDuration(minutes);
  return /^\d+ giờ \d+$/.test(short) ? `${short} phút` : short;
}

// --- Đơn của tôi (design my-account 4.4) -----------------------------------------------------

/**
 * Thời điểm (ISO UTC) → "18:00 Thứ Sáu 13/11/2026" theo giờ Việt Nam: hạn huỷ đơn, "Đã huỷ lúc …".
 * Ngày lấy theo giờ VN rồi mới tính thứ, nên 17:00Z (00:00 VN hôm sau) → "00:00 Thứ Bảy 14/11/2026".
 */
export function formatDeadline(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year, hour, minute } = vnParts(date);
  return `${hour}:${minute} ${formatWeekdayDate(`${year}-${month}-${day}`)}`;
}

// --- Lịch nhân viên (design staff-schedule 4.2, BR-04, Q-QA-07) -------------------------------

const VN_MOBILE = /^0\d{9}$/;

/**
 * Số điện thoại khách để hiển thị: đúng 10 chữ số bắt đầu bằng 0 → "0901 234 567"; còn lại (số cũ,
 * "+84…", sai dạng) trả nguyên văn, không ném lỗi.
 */
export function formatPhone(phone: string): string {
  const trimmed = phone.trim();
  if (!VN_MOBILE.test(trimmed)) return trimmed;
  return `${trimmed.slice(0, 4)} ${trimmed.slice(4, 7)} ${trimmed.slice(7)}`;
}

/**
 * SĐT khách để hiển thị theo cờ `contactMasked` của API (admin-bookings 2.11, C-1): chuỗi đã che
 * ("09******12") giữ nguyên văn, không qua formatPhone; số thật → formatPhone.
 */
export function displayPhone(phone: string, masked: boolean): string {
  return masked ? phone : formatPhone(phone);
}

/** Link gọi điện: bỏ mọi khoảng trắng, "0901 234 567" → "tel:0901234567". */
export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/\s+/g, "")}`;
}

// --- Quản lý đơn, lịch tổng (design admin-bookings 4.2, 4.3, BR-12) ---------------------------

/** Thời điểm (ISO UTC) → "10:15 20/11/2026" (giờ trước ngày, giờ Việt Nam) – lịch sử đơn. */
export function formatDateTimeVn(input: DateInput): string {
  const date = toDate(input);
  if (!date) return EMPTY_VALUE;
  const { day, month, year, hour, minute } = vnParts(date);
  return `${hour}:${minute} ${day}/${month}/${year}`;
}

/**
 * Tuần từ Thứ Hai "yyyy-MM-dd" (ngày VN) → "23/11 – 29/11/2026"; tuần qua năm ghi đủ năm hai đầu:
 * "28/12/2026 – 03/01/2027". Tính bằng Date.UTC nên không phụ thuộc múi giờ máy. Sai → "—".
 */
export function formatWeekRange(weekStart: string): string {
  const match = DATE_STRING.exec(weekStart);
  if (!match) return EMPTY_VALUE;
  const [, year, month, day] = match;
  const start = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (start.getUTCDate() !== Number(day)) return EMPTY_VALUE;
  const end = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000);
  const endText = `${pad2(end.getUTCDate())}/${pad2(end.getUTCMonth() + 1)}/${end.getUTCFullYear()}`;
  return end.getUTCFullYear() === start.getUTCFullYear()
    ? `${day}/${month} – ${endText}`
    : `${day}/${month}/${year} – ${endText}`;
}

// --- Luồng đặt sân, đợt 3 (ui-polish design-wave3) ----------------------------------------------

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/**
 * Ngày "yyyy-MM-dd" (ngày Việt Nam) → "T3 02/12" (thứ viết tắt + dd/MM; Chủ nhật → "CN"), dòng tóm
 * tắt gọn của thanh dính đáy. Tính thứ bằng Date.UTC nên không phụ thuộc múi giờ máy. Sai → "—".
 */
export function formatShortDayDate(date: string): string {
  const match = DATE_STRING.exec(date);
  if (!match) return EMPTY_VALUE;
  const [, year, month, day] = match;
  const utc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (utc.getUTCDate() !== Number(day)) return EMPTY_VALUE;
  return `${WEEKDAY_SHORT[utc.getUTCDay()]} ${day}/${month}`;
}

/** Thứ viết tắt của ngày trong tuần (0 = Chủ nhật … 6 = Thứ Bảy): 2 → "T3". Sai → "—". */
export function formatWeekdayShort(dayOfWeek: number): string {
  return WEEKDAY_SHORT[dayOfWeek] ?? EMPTY_VALUE;
}

/** Như `formatRangeFrom` nhưng không khoảng trắng quanh gạch: ("18:00", 90) → "18:00–19:30". */
export function formatRangeFromCompact(start: string, minutes: number): string {
  const text = formatRangeFrom(start, minutes);
  return text === EMPTY_VALUE ? EMPTY_VALUE : text.replace(" – ", "–");
}

/** Mã đơn hiển thị cho khách: id 123 → "#000123" (ít nhất 6 chữ số). */
export function formatBookingCode(id: number): string {
  return `#${String(id).padStart(6, "0")}`;
}

const VN_DATE_INPUT = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** Ô nhập "dd/MM/yyyy" → "yyyy-MM-dd" khi là ngày có thật; khác → null. Không qua Date theo giờ máy. */
export function parseVnDateInput(text: string): string | null {
  const match = VN_DATE_INPUT.exec(text.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return parsed.toISOString().slice(0, 10) === iso ? iso : null;
}

/** "yyyy-MM-dd" → chuỗi cho ô nhập "dd/MM/yyyy"; rỗng / sai dạng → "" (ô trống, không hiện "—"). */
export function formatVnDateInput(date: string | null | undefined): string {
  if (!date) return "";
  const text = formatDateString(date);
  return text === EMPTY_VALUE ? "" : text;
}

/** Gõ dần chữ số thành "dd/MM/yyyy": giữ tối đa 8 chữ số, tự chèn "/" sau ngày và tháng. */
export function maskVnDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

// --- Thống kê, chi phí (design admin-analytics 4.3, BR-17) -----------------------------------------

const MINUS = "−";

/**
 * Tiền có dấu âm đúng kiểu thống kê: "-3800000" → "−3.800.000 ₫" (dấu trừ U+2212, không phải gạch
 * nối). Số dương / 0 như `formatVnd`. Chuỗi số nguyên đi qua BigInt nên tổng rất lớn vẫn đúng.
 */
export function formatSignedVnd(amount: MoneyInput): string {
  const text = formatVnd(amount);
  return text.startsWith("-") ? `${MINUS}${text.slice(1)}` : text;
}

/** Khoá tháng "2026-12" → "12/2026". Sai định dạng → "—". */
export function formatMonthKey(month: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  return match ? `${match[2]}/${match[1]}` : EMPTY_VALUE;
}

/** Số phút đã bán → "121,5 giờ" (1 chữ số thập phân kiểu Việt Nam). */
export function formatSoldHours(minutes: number): string {
  const text = formatHours(minutes);
  return text === EMPTY_VALUE ? EMPTY_VALUE : `${text} giờ`;
}

/** Chênh lệch điểm phần trăm: -3 → "−3 điểm %", 2 → "2 điểm %". */
export function formatPoints(points: number): string {
  if (!Number.isFinite(points)) return EMPTY_VALUE;
  const body = integerFormatter.format(Math.abs(points));
  return `${points < 0 ? MINUS : ""}${body} điểm %`;
}

/** Phần trăm có dấu âm U+2212: -119 → "−119%", 42 → "42%". */
export function formatSignedPercent(value: number): string {
  if (!Number.isFinite(value)) return EMPTY_VALUE;
  return `${value < 0 ? MINUS : ""}${integerFormatter.format(Math.abs(value))}%`;
}

const compactFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** Nhãn rút gọn trên trục biểu đồ: 1.500.000 → "1,5 tr", 2.000.000.000 → "2 tỷ", −5.000 → "−5 k". */
export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return EMPTY_VALUE;
  const abs = Math.abs(value);
  const sign = value < 0 ? MINUS : "";
  if (abs >= 1e9) return `${sign}${compactFormatter.format(abs / 1e9)} tỷ`;
  if (abs >= 1e6) return `${sign}${compactFormatter.format(abs / 1e6)} tr`;
  if (abs >= 1e3) return `${sign}${compactFormatter.format(abs / 1e3)} k`;
  return `${sign}${compactFormatter.format(abs)}`;
}
