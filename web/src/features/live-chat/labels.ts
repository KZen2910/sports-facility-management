import type { ChatMessage, ChatSide, CloseReason } from "./types";

// Chữ hiển thị của chat (tiếng Việt). Tin SYSTEM do máy chủ gửi `text` rỗng + `systemCode`, client tự dịch.

const SYSTEM_TEXT: Record<string, { customer: string; staff: string }> = {
  CLOSED_BY_CUSTOMER: {
    customer: "Bạn đã kết thúc trò chuyện",
    staff: "Khách đã kết thúc trò chuyện",
  },
  CLOSED_BY_STAFF: {
    customer: "Nhân viên đã kết thúc trò chuyện",
    staff: "Nhân viên đã kết thúc trò chuyện",
  },
  CLOSED_INACTIVE: {
    customer: "Cuộc trò chuyện đã tự kết thúc do không có tin mới",
    staff: "Cuộc trò chuyện đã tự kết thúc do không có tin mới",
  },
  CUSTOMER_DEACTIVATED: {
    customer: "Tài khoản khách đã ngừng",
    staff: "Tài khoản khách đã ngừng",
  },
};

/** Mã lạ không làm hỏng giao diện: hiện câu chung. */
export const SYSTEM_FALLBACK_TEXT = "Thông báo từ hệ thống";

export function systemText(code: string | undefined, side: ChatSide): string {
  const entry = code ? SYSTEM_TEXT[code] : undefined;
  return entry ? entry[side] : SYSTEM_FALLBACK_TEXT;
}

const CLOSE_REASON_CODE: Record<CloseReason, string> = {
  CUSTOMER: "CLOSED_BY_CUSTOMER",
  STAFF: "CLOSED_BY_STAFF",
  INACTIVE: "CLOSED_INACTIVE",
  CUSTOMER_DEACTIVATED: "CUSTOMER_DEACTIVATED",
};

/** Dòng báo cuộc đã kết thúc theo lý do (dùng cho danh sách "Cuộc trò chuyện trước"). */
export const closeReasonText = (reason: CloseReason | null, side: ChatSide): string =>
  reason ? systemText(CLOSE_REASON_CODE[reason], side) : "Cuộc trò chuyện đã kết thúc";

/**
 * Tên người gửi hiển thị cho KHÁCH (BR-08): "<tên> – Nhân viên <cụm>" hoặc "<tên> – Quản lý".
 * Tin của khách và tin hệ thống không có nhãn (null).
 */
export function senderLabelForCustomer(message: ChatMessage, venueName: string): string | null {
  const sender = message.sender;
  if (!sender || sender.role === "CUSTOMER") return null;
  return sender.role === "ADMIN"
    ? `${sender.name} – Quản lý`
    : `${sender.name} – Nhân viên ${venueName}`;
}

/** Tên đầy đủ người gửi ở Hộp thư; `admin` = có nhãn "Quản lý" cạnh tên. */
export function senderLabelForStaff(message: ChatMessage): { name: string; admin: boolean } | null {
  const sender = message.sender;
  if (!sender) return null;
  return { name: sender.name, admin: sender.role === "ADMIN" };
}

export const SUMMARY_LABEL = "Đã hỏi Rái Cá";

/** Tin tóm tắt: mỗi câu một dòng. */
export const summaryLines = (text: string): string[] =>
  text.split("\n").filter((line) => line.trim() !== "");

/** Dòng đầu khung chat theo giờ trực do MÁY CHỦ tính (BR-05), không theo đồng hồ máy khách. */
export function dutyLine(
  venue: { name: string; openTime: string; closeTime: string },
  onDuty: boolean,
) {
  return onDuty
    ? `Nhân viên ${venue.name} sẽ trả lời bạn sớm`
    : `Ngoài giờ trực (${venue.openTime}–${venue.closeTime}). Bạn cứ để lại lời nhắn, nhân viên sẽ trả lời khi vào ca`;
}

export const DEMO_NOTICE_TEXT = "Tài khoản demo dùng chung – không gửi thông tin cá nhân";
export const MAX_LENGTH_NOTICE = "Tối đa 1.000 ký tự";
export const RECONNECTING_TEXT = "Đang kết nối lại…";
