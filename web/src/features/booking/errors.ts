import { z } from "zod";
import {
  INVALID_RESPONSE,
  NETWORK_ERROR,
  TOO_MANY_REQUESTS,
  isApiError,
  type ApiError,
} from "@/lib/api";
import { formatSessionDates, formatVnd } from "@/lib/format";
import {
  ACTIVE_RECURRING_LIMIT,
  DAILY_RECURRING_LIMIT,
  DAILY_RECURRING_WINDOW_HOURS,
  WEEKS_INVALID_MESSAGE,
} from "./constants";
import type { Booking, BreakdownItem, RecurringView } from "./types";

// Câu tiếng Việt theo error.code của đặt sân (design booking 2.3, BR-13). Không hiện mã HTTP hay
// tên mã cho người dùng. Dùng chung cho lỗi báo giá (price-summary) và lỗi xác nhận (booking-alert).

/** Câu mặc định: lỗi máy chủ, mạng, mã lạ. */
export const BOOKING_FALLBACK_MESSAGE = "Không đặt được sân, vui lòng thử lại";
export const NOT_FOUND_MESSAGE = "Không tìm thấy sân để đặt";
export const QUOTE_RETRY_MESSAGE = "Không lấy được giá, vui lòng thử lại";

export const BOOKING_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  BAD_REQUEST: BOOKING_FALLBACK_MESSAGE,
  FORBIDDEN: "Chỉ tài khoản khách hàng được đặt sân",
  // [Q-QA-06] báo giá trả NOT_FOUND, booking-context trả COURT_NOT_FOUND: cùng một câu
  NOT_FOUND: NOT_FOUND_MESSAGE,
  COURT_NOT_FOUND: NOT_FOUND_MESSAGE,
  BOOKING_CONFLICT: "Khung giờ này đã có người đặt, vui lòng chọn giờ khác",
  ALREADY_BOOKED: "Bạn đã đặt khung giờ này rồi",
  INVALID_DURATION: "Mỗi lần đặt từ 1 đến 4 giờ",
  PAST_TIME: "Không thể đặt khung giờ đã qua",
  OUT_OF_BOOKING_WINDOW: "Chỉ đặt được từ hôm nay đến 13 ngày tới",
  COURT_UNAVAILABLE: "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
  NO_PRICE_RULE: "Sân chưa có giá cho khung giờ này",
  BOOKING_LIMIT_REACHED: "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi",
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại sau ít giây",
};

/** 401: không hiện câu, trang chuyển sang /login?next=… */
export const isAuthError = (error: unknown): boolean =>
  isApiError(error) && (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED");

export const errorCode = (error: unknown): string | null => (isApiError(error) ? error.code : null);

// details của lỗi là dữ liệu từ mạng: kiểm bằng Zod thay vì ép kiểu `as` (gợi ý 11). Không dùng
// .strict(): API thêm trường mới không làm hỏng giao diện.
const moneySchema = z.string().regex(/^\d+$/);
const sportSchema = z.object({ id: z.number().int(), name: z.string() });

const breakdownItemSchema = z.object({
  start: z.string(),
  end: z.string(),
  pricePerHour: moneySchema,
  amount: moneySchema,
});

const priceChangedSchema = z.object({
  totalPrice: moneySchema,
  // Chi tiết sai dạng không chặn câu "tổng mới là …": bỏ chi tiết, báo giá được tải lại sau đó
  breakdown: z.array(breakdownItemSchema).catch([]),
});

const bookingStatusSchema = z.enum(["PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"]);

const bookingSchema = z.object({
  id: z.number().int(),
  courtId: z.number().int(),
  startAt: z.string(),
  endAt: z.string(),
  totalPrice: moneySchema,
  status: bookingStatusSchema,
  court: z.object({ id: z.number().int(), name: z.string(), sport: sportSchema }),
  venue: z.object({
    id: z.number().int(),
    slug: z.string(),
    name: z.string(),
    address: z.string(),
  }),
});

type PriceChangedDetails = { totalPrice: string; breakdown: BreakdownItem[] };

/** `details` của 409 PRICE_CHANGED (dữ liệu công khai). Sai dạng → null. */
export function priceChangedDetails(error: unknown): PriceChangedDetails | null {
  if (!isApiError(error) || error.code !== "PRICE_CHANGED") return null;
  const parsed = priceChangedSchema.safeParse(error.details);
  return parsed.success ? parsed.data : null;
}

/** Đơn của chính khách trong `details.booking` của 409 ALREADY_BOOKED. Sai dạng → null. */
export function alreadyBookedBooking(error: unknown): Booking | null {
  if (!isApiError(error) || error.code !== "ALREADY_BOOKED") return null;
  const parsed = z.object({ booking: bookingSchema }).safeParse(error.details);
  return parsed.success ? parsed.data.booking : null;
}

/** Câu phụ thuộc dữ liệu trong lỗi, dùng chung cho đặt một lần và đặt chuỗi. */
function dynamicMessage(error: ApiError): string | null {
  if (error.code === "PRICE_CHANGED") {
    const details = priceChangedDetails(error);
    // [Q-QA-10] web tự ghép câu có giá mới, không dùng message của API
    return details
      ? `Giá sân vừa thay đổi, tổng mới là ${formatVnd(details.totalPrice)}. Vui lòng xác nhận lại`
      : "Giá sân vừa thay đổi, vui lòng xác nhận lại";
  }
  // Câu có giờ mở cửa thật của cụm do API ghép
  if (error.code === "OUTSIDE_OPENING_HOURS") {
    return error.message.trim() !== ""
      ? error.message
      : "Khung giờ này nằm ngoài giờ mở cửa của sân";
  }
  return null;
}

/** Câu hiển thị cho một lỗi của đặt sân / báo giá (TC-120). 401 trả "" (nơi gọi chuyển trang). */
export function bookingErrorMessage(error: unknown): string {
  if (!isApiError(error)) return BOOKING_FALLBACK_MESSAGE;
  if (isAuthError(error)) return "";
  return dynamicMessage(error) ?? BOOKING_ERROR_MESSAGES[error.code] ?? BOOKING_FALLBACK_MESSAGE;
}

// --- Đặt định kỳ (design recurring-booking 4.4) -------------------------------------------------

export const RECURRING_FALLBACK_MESSAGE = "Không đặt được chuỗi, vui lòng thử lại";
export const PREVIEW_RETRY_MESSAGE = "Không lấy được thông tin các buổi";

/** Mã không có ở đây dùng câu của đặt một lần (PAST_TIME, COURT_UNAVAILABLE, …). */
const RECURRING_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  ...BOOKING_ERROR_MESSAGES,
  BAD_REQUEST: RECURRING_FALLBACK_MESSAGE,
  // Q-QA-03: dùng cả khi buổi trùng là đơn của chính khách
  BOOKING_CONFLICT: "Có buổi đã có người đặt, chưa có buổi nào được đặt",
  ALREADY_BOOKED: "Bạn đã đặt chuỗi này rồi",
  OUT_OF_BOOKING_WINDOW: "Ngày bắt đầu chỉ được từ hôm nay đến 13 ngày tới",
  RECURRING_LIMIT_REACHED: `Bạn đã có ${ACTIVE_RECURRING_LIMIT} chuỗi định kỳ đang hoạt động, hãy huỷ bớt trước khi đặt thêm`,
  // C-1 (design 2.12): một chuỗi đang hoạt động / cụm sân, 5 chuỗi tạo / 24 giờ
  RECURRING_VENUE_LIMIT_REACHED:
    "Bạn đã có một chuỗi định kỳ đang hoạt động ở cụm sân này, hãy huỷ chuỗi đó trước khi đặt thêm",
  RECURRING_DAILY_LIMIT_REACHED: `Bạn đã tạo ${DAILY_RECURRING_LIMIT} chuỗi định kỳ trong ${DAILY_RECURRING_WINDOW_HOURS} giờ qua, vui lòng thử lại sau`,
  SERVER_BUSY: RECURRING_FALLBACK_MESSAGE,
};

/**
 * Giới hạn số chuỗi: gửi lại vẫn bị chặn nên khoá nút cho tới khi tải lại trang (design 4.4). Câu báo
 * giữ nguyên khi khách đổi lựa chọn. Mã có link "Xem đơn của tôi" nằm ở `LIMIT_LINK_CODES`.
 */
export const SERIES_LOCK_CODES: ReadonlySet<string> = new Set([
  "RECURRING_LIMIT_REACHED",
  "RECURRING_VENUE_LIMIT_REACHED",
  "RECURRING_DAILY_LIMIT_REACHED",
]);

/**
 * Lỗi giới hạn mà khách tự gỡ được bằng cách huỷ đơn / chuỗi ở "Đơn của tôi" → kèm link. Giới hạn
 * 24 giờ không gỡ được bằng huỷ (chuỗi đã huỷ vẫn tính) nên không có link.
 */
export const LIMIT_LINK_CODES: ReadonlySet<string> = new Set([
  "BOOKING_LIMIT_REACHED",
  "RECURRING_LIMIT_REACHED",
  "RECURRING_VENUE_LIMIT_REACHED",
]);

const recurringViewSchema = z.object({
  id: z.number().int(),
  dayOfWeek: z.number().int(),
  startTime: z.string(),
  endTime: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  weeks: z.number().int(),
  status: z.enum(["ACTIVE", "CANCELLED", "ENDED"]),
  totalPrice: moneySchema,
  court: z.object({ id: z.number().int(), name: z.string(), sport: sportSchema }),
  venue: z.object({
    id: z.number().int(),
    slug: z.string(),
    name: z.string(),
    address: z.string(),
    isActive: z.boolean(),
  }),
  sessions: z.array(
    z.object({
      id: z.number().int(),
      index: z.number().int(),
      startAt: z.string(),
      endAt: z.string(),
      totalPrice: moneySchema,
      status: bookingStatusSchema,
      cancelledAt: z.string().nullable(),
      cancellable: z.boolean(),
      cancelDeadline: z.string().nullable(),
    }),
  ),
  cancellableCount: z.number().int(),
});

/** Chuỗi của chính khách trong `details.recurring` của 409 ALREADY_BOOKED. Sai dạng → null. */
export function alreadyBookedRecurring(error: unknown): RecurringView | null {
  if (!isApiError(error) || error.code !== "ALREADY_BOOKED") return null;
  const parsed = z.object({ recurring: recurringViewSchema }).safeParse(error.details);
  return parsed.success ? parsed.data.recurring : null;
}

/** Các ngày trùng trong `details.conflictDates` của 409 BOOKING_CONFLICT. Sai dạng → []. */
export function conflictDatesOf(error: unknown): string[] {
  if (!isApiError(error) || error.code !== "BOOKING_CONFLICT") return [];
  const parsed = z
    .object({ conflictDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)) })
    .safeParse(error.details);
  return parsed.success ? parsed.data.conflictDates : [];
}

const isWeeksError = (error: ApiError): boolean => {
  const parsed = z.array(z.object({ field: z.string() })).safeParse(error.details);
  return parsed.success && parsed.data.some((d) => d.field === "weeks");
};

/** Câu hiển thị cho lỗi của xem trước / đặt chuỗi. 401 trả "" (nơi gọi chuyển trang). */
export function recurringErrorMessage(error: unknown): string {
  if (!isApiError(error)) return RECURRING_FALLBACK_MESSAGE;
  if (isAuthError(error)) return "";
  if (error.code === "BOOKING_CONFLICT") {
    const dates = conflictDatesOf(error);
    if (dates.length > 0) {
      return `Có ${dates.length} buổi đã có người đặt: ${formatSessionDates(dates)}. Chưa có buổi nào được đặt`;
    }
  }
  if (error.code === "BAD_REQUEST" && isWeeksError(error)) return WEEKS_INVALID_MESSAGE;
  return (
    dynamicMessage(error) ?? RECURRING_ERROR_MESSAGES[error.code] ?? RECURRING_FALLBACK_MESSAGE
  );
}

const RETRYABLE_CODES = new Set([
  NETWORK_ERROR,
  INVALID_RESPONSE,
  "INTERNAL_ERROR",
  TOO_MANY_REQUESTS,
  "SERVER_BUSY",
]);

/**
 * Lỗi tạm thời (mạng, 5xx, 429): gửi lại có thể thành công → có nút "Thử lại" [Q-QA-08].
 * Lỗi nghiệp vụ (NO_PRICE_RULE, PAST_TIME, …) gửi lại vẫn vậy → không có "Thử lại".
 */
export function isRetryableError(error: unknown): boolean {
  if (!isApiError(error)) return true;
  if (RETRYABLE_CODES.has(error.code)) return true;
  return error.status === 0 || error.status >= 500;
}

/**
 * Lỗi "mơ hồ" của lúc gửi đơn: không biết máy chủ đã tạo đơn hay chưa (mất mạng, phản hồi không đọc
 * được, máy chủ bận). Giữ lựa chọn và cho "Thử lại" (realtime-slots AC-02.5): gửi lại cùng dữ liệu sẽ
 * nhận ALREADY_BOOKED nếu đơn đã tạo, không thể tạo đơn trùng.
 */
export const AMBIGUOUS_SUBMIT_CODES: ReadonlySet<string> = new Set([
  NETWORK_ERROR,
  INVALID_RESPONSE,
  "SERVER_BUSY",
]);

export const isAmbiguousSubmitError = (error: unknown): boolean =>
  isApiError(error) && AMBIGUOUS_SUBMIT_CODES.has(error.code);

/** Kiểu khối báo lỗi (Figma dat-san/loi): vàng cho đổi giá, xám cho "đã đặt rồi", còn lại đỏ. */
export type AlertTone = "destructive" | "warning" | "neutral";

export const alertTone = (error: unknown): AlertTone => {
  const code = errorCode(error);
  if (code === "PRICE_CHANGED") return "warning";
  if (code === "ALREADY_BOOKED") return "neutral";
  return "destructive";
};
