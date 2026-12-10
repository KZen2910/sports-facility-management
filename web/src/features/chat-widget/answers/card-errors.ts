import { NETWORK_ERROR, TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import { DEFAULT_ERROR_MESSAGE, getErrorMessage } from "@/lib/error-messages";
import { formatVnd } from "@/lib/format";
import { priceChangedCard } from "./ai-client";
import type { ProposalCard } from "./ai-types";

// Thông báo trên thẻ xác nhận theo error.code (design ai-assistant 2.7). Mã của service đặt / huỷ được
// giữ nguyên nên câu chữ khớp trang đặt sân / Đơn của tôi. Không bao giờ hiện mã HTTP hay tên mã.

export const CARD_EXPIRED_MESSAGE = "Đề xuất đã hết hạn, bạn hỏi lại nhé";
export const CARD_FALLBACK_MESSAGE = "Không thực hiện được, bạn hỏi lại Rái Cá nhé";

/** Lỗi nghiệp vụ: máy chủ đã đóng đề xuất, bấm lại không đổi được kết quả → thẻ khoá hẳn. */
const CLOSED_MESSAGES: Readonly<Record<string, string>> = {
  BOOKING_CONFLICT: "Khung giờ này đã có người đặt, vui lòng chọn giờ khác",
  ALREADY_BOOKED: "Bạn đã đặt khung giờ này rồi",
  BOOKING_LIMIT_REACHED: "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi",
  PAST_TIME: "Không thể đặt khung giờ đã qua",
  OUT_OF_BOOKING_WINDOW: "Chỉ đặt được từ hôm nay đến 13 ngày tới",
  OUTSIDE_OPENING_HOURS: "Khung giờ này nằm ngoài giờ mở cửa của sân",
  COURT_UNAVAILABLE: "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác",
  NO_PRICE_RULE: "Sân chưa có giá cho khung giờ này",
  INVALID_DURATION: "Mỗi lần đặt từ 1 đến 4 giờ",
  COURT_NOT_FOUND: "Không tìm thấy sân con",
  NOT_FOUND: "Không tìm thấy đơn",
  BOOKING_ALREADY_CANCELLED: "Đơn này đã được huỷ trước đó",
  CANCEL_DEADLINE_PASSED: "Đã quá thời hạn huỷ (24 giờ trước giờ chơi)",
  BOOKING_NOT_CANCELLABLE: "Đơn này không thể huỷ",
  // Chỉ dùng khi máy chủ báo đổi giá mà thiếu thẻ mới (sai dạng): không cho bấm tiếp với giá không thấy
  PRICE_CHANGED: "Giá đã thay đổi, bạn hỏi lại Rái Cá để có giá mới nhé",
};

export const isClosedCode = (code: string): boolean => code in CLOSED_MESSAGES;

export const closedMessage = (code: string | undefined): string =>
  (code ? CLOSED_MESSAGES[code] : undefined) ?? CARD_FALLBACK_MESSAGE;

/** Lỗi tạm thời: thẻ vẫn bấm lại được. */
const RETRY_MESSAGES: Readonly<Record<string, string>> = {
  [TOO_MANY_REQUESTS]: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
  SERVER_BUSY: "Hệ thống đang bận, vui lòng thử lại",
  [NETWORK_ERROR]: "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại",
  SESSION_EXPIRED: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
  UNAUTHORIZED: "Bạn cần đăng nhập để tiếp tục",
  FORBIDDEN: "Chỉ tài khoản khách hàng được đặt hoặc huỷ sân",
};

export type CardOutcome =
  /** 410: đề xuất hết hạn (hoặc không còn). */
  | { kind: "expired" }
  /** 409 PROPOSAL_BUSY: một cú bấm khác đang xử lý, không hiện gì (nút đang khoá). */
  | { kind: "busy" }
  /** 409 PRICE_CHANGED: thẻ mới (giá mới, PENDING), phải bấm lại. */
  | { kind: "repriced"; card: ProposalCard; message: string }
  /** Lỗi nghiệp vụ: khoá thẻ, ghi mã để mở lại vẫn đúng câu. */
  | { kind: "closed"; code: string }
  /** Lỗi tạm thời: giữ thẻ, hiện câu, bật lại nút. */
  | { kind: "retry"; message: string };

export function cardOutcome(error: unknown): CardOutcome {
  if (!isApiError(error)) return { kind: "retry", message: CARD_FALLBACK_MESSAGE };
  if (error.code === "PROPOSAL_EXPIRED") return { kind: "expired" };
  if (error.code === "PROPOSAL_BUSY") return { kind: "busy" };
  if (error.code === "PRICE_CHANGED") {
    const card = priceChangedCard(error);
    if (card) {
      return {
        kind: "repriced",
        card,
        message: `Giá đã thay đổi thành ${formatVnd(card.totalPrice)}, vui lòng xác nhận lại`,
      };
    }
    return { kind: "closed", code: "PRICE_CHANGED" };
  }
  if (isClosedCode(error.code)) return { kind: "closed", code: error.code };
  const message = RETRY_MESSAGES[error.code] ?? getErrorMessage(error);
  return {
    kind: "retry",
    message: message === DEFAULT_ERROR_MESSAGE ? CARD_FALLBACK_MESSAGE : message,
  };
}
