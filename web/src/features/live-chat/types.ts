// Kiểu dữ liệu của chat với nhân viên, khớp DTO của API (api/src/modules/chat/chat.view.ts) và
// docs/api/openapi.json. Chỉ là khai báo kiểu: dữ liệu từ máy chủ không được kiểm tra lúc chạy, riêng
// luồng SSE có kiểm tra dạng trong lib/realtime/event-stream.ts.

/** Phía người đang xem: khách (widget) hoặc nhân viên / Quản lý (Hộp thư). */
export type ChatSide = "customer" | "staff";

export type MessageKind = "TEXT" | "SUMMARY" | "SYSTEM";
export type SenderRole = "CUSTOMER" | "STAFF" | "ADMIN";
export type ConversationStatus = "OPEN" | "CLOSED";
export type CloseReason = "CUSTOMER" | "STAFF" | "INACTIVE" | "CUSTOMER_DEACTIVATED";

/** Phía khách không nhận `sender.id` của nhân viên / Quản lý. */
export type ChatSender = { id?: number; name: string; role: SenderRole };

export type ChatMessage = {
  id: number;
  conversationId: number;
  kind: MessageKind;
  /** Tin SYSTEM có `text` rỗng và `systemCode`; client tự dịch sang tiếng Việt (labels.ts). */
  text: string;
  systemCode?: string;
  sender: ChatSender | null;
  clientMsgId: string | null;
  createdAt: string;
};

/** Tin nhận qua SSE: kèm cụm của cuộc. */
export type StreamMessage = ChatMessage & { venueId: number };

export type VenueView = { id: number; name: string; openTime: string; closeTime: string };

export type Conversation = {
  id: number;
  status: ConversationStatus;
  closeReason: CloseReason | null;
  venue: VenueView;
  onDuty: boolean;
  openedOffDuty: boolean;
  createdAt: string;
  closedAt: string | null;
  lastMessageAt: string;
  customerLastReadId: number;
  staffLastReadId: number;
  unread: number;
  /** Bản demo: khung chat của Khách demo hiện dòng cảnh báo (BR-19). */
  demoNotice: boolean;
};

/** Chi tiết cuộc phía nhân viên: thêm khách và slug cụm. */
export type StaffConversation = Conversation & {
  venue: VenueView & { slug: string };
  customer: { id: number; name: string; phone: string | null; contactMasked: boolean };
};

export type StartVenue = {
  id: number;
  name: string;
  slug: string;
  openTime: string;
  closeTime: string;
  onDuty: boolean;
};

export type StartData = {
  current: Conversation | null;
  suggestedVenueId: number | null;
  venues: StartVenue[];
  remainingToday: number;
  demoNotice: boolean;
};

export type LastMessage = {
  kind: MessageKind;
  text: string;
  systemCode?: string;
  senderRole: SenderRole | "SYSTEM";
  createdAt: string;
};

export type HistoryItem = {
  id: number;
  venue: { id: number; name: string };
  createdAt: string;
  closedAt: string | null;
  closeReason: CloseReason | null;
  lastMessage: LastMessage | null;
};

export type InboxItem = {
  id: number;
  status: ConversationStatus;
  venue: { id: number; name: string };
  customer: { id: number; name: string };
  lastMessage: LastMessage | null;
  unread: number;
  openedOffDuty: boolean;
  lastMessageAt: string;
};

export type InboxMeta = { page: number; pageSize: number; total: number; totalPages: number };

export type UnreadData = { conversationId: number | null; count: number };

export type MessagesPage = {
  data: ChatMessage[];
  meta: { hasMore: boolean; nextBefore: number | null };
};
