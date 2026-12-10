// Kiểu dữ liệu của trợ lý AI trong widget (design ai-assistant 2.3, 2.5, 2.6). Khớp
// api/src/modules/ai/ai.types.ts; dữ liệu từ mạng được kiểm bằng tay trong ai-client.ts (không dùng Zod
// ở tầng 1, ngân sách 25 KB).

/** Liên kết có kiểu: máy chủ dựng từ kết quả tool, web tự ghép href và kiểm lại (links.ts). */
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

export type ProposalKind = "BOOK" | "CANCEL";

export type ProposalCard = {
  id: string;
  kind: ProposalKind;
  status: "PENDING" | "DONE" | "EXPIRED";
  /** ISO; hết hạn khi now >= expiresAt. */
  expiresAt: string;
  venue: { slug: string; name: string };
  court: { id: number; name: string; sport: string };
  startAt: string;
  endAt: string;
  /** Chuỗi Decimal VND. */
  totalPrice: string;
  bookingId: number | null;
};

/**
 * Trạng thái thẻ phía web: thêm DISMISSED (khách bấm Bỏ qua / Giữ đơn) và CLOSED (máy chủ đã đóng đề
 * xuất vì lỗi nghiệp vụ, mã lỗi giữ ở `closedCode` để mở lại từ sessionStorage vẫn đúng câu).
 */
export type CardStatus = ProposalCard["status"] | "DISMISSED" | "CLOSED";
export type CardView = Omit<ProposalCard, "status"> & {
  status: CardStatus;
  closedCode?: string;
};

export type AiQuota = { limit: number; remaining: number; resetAt: string };

export type AiStatus = {
  available: boolean;
  reason: "OFF" | "ROLE" | "BUDGET" | null;
  quota: AiQuota | null;
};

/** Một câu trả lời thành công của /ask. `refusal` đã được đổi thành câu soạn sẵn ở ai-source. */
export type AiAnswer = {
  kind: "ai" | "refusal";
  text: string;
  links: AiLink[];
  action: AiAction | null;
  card: ProposalCard | null;
  quota: AiQuota | null;
};

/** Phần AI của một tin bot (lưu trong hội thoại và sessionStorage). */
export type AiMessage = {
  text: string;
  links: AiLink[];
  action: AiAction | null;
  card: CardView | null;
  /** Thông báo lỗi / hết lượt của AI (không gửi lại cho mô hình, linh vật xin lỗi). */
  notice?: true;
};

/** Một tin trong ngữ cảnh gửi /ask (tối đa 10 tin gần nhất). */
export type RecentMessage = { role: "user" | "assistant"; text: string };

export type ConfirmResult = { card: ProposalCard };
