import type { BookingView } from "../bookings/booking.service";
import type { MyBookingView } from "../bookings/booking.mine.service";

// Kiểu dùng chung của module AI (design ai-assistant 2.3, 2.5, 2.6). Không import Express.

// ----- Liên kết có kiểu (máy chủ dựng từ kết quả tool; web tự ghép href và kiểm lại) -----
export type AiLink =
  | { type: "venue"; slug: string; label: string }
  | {
      type: "booking";
      courtId: number;
      date: string; // yyyy-MM-dd (giờ VN)
      start: string; // HH:mm
      duration: number; // phút
      mode: "recurring";
      weeks: number;
      label: string;
    }
  | { type: "path"; href: string; label: string };

export type AiAction = "handoff" | "login";

// ----- Thẻ xác nhận -----
export type ProposalKind = "BOOK" | "CANCEL";

export type ProposalCard = {
  id: string;
  kind: ProposalKind;
  status: "PENDING" | "DONE" | "EXPIRED";
  expiresAt: string; // ISO, web khoá nút khi qua mốc này
  venue: { slug: string; name: string };
  court: { id: number; name: string; sport: string };
  startAt: string;
  endAt: string;
  totalPrice: string; // chuỗi Decimal VND
  bookingId: number | null; // CANCEL: đơn bị huỷ; BOOK sau khi DONE: đơn mới
};

// Kết quả bấm xác nhận (lưu trong đề xuất để bấm lại trả đúng kết quả cũ). Đặt ở đây để ai.proposals
// và ai.confirm.service không import vòng lẫn nhau.
export type ConfirmBookResult = { card: ProposalCard; booking: BookingView };
export type ConfirmCancelResult = {
  card: ProposalCard;
  booking: MyBookingView;
  undo: { eventId: number; undoUntil: string };
};
export type ConfirmResult = ConfirmBookResult | ConfirmCancelResult;

// ----- Ngữ cảnh chạy tool (bước 25 MCP dùng lại với actor khác) -----
// guest / customer: chat bước 24. staff / admin: chỉ MCP (vai trò đọc từ DB mỗi request, ADR-0024).
export type ToolActor =
  | { kind: "guest" }
  | { kind: "customer"; userId: number }
  | { kind: "staff"; userId: number }
  | { kind: "admin"; userId: number };

export type ToolEffects = {
  links?: AiLink[];
  card?: ProposalCard;
  action?: AiAction;
};

// Kết quả một tool: `data` là JSON gọn gửi cho mô hình; `effects` do máy chủ dùng để dựng links /
// card / action của câu trả lời (không bao giờ lấy từ chữ của mô hình).
export type ToolOutcome = { data: unknown; effects?: ToolEffects };
