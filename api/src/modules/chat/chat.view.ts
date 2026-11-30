import type { ChatConversation, ChatMessage } from "../../generated/prisma/client";
import type {
  ChatCloseReason,
  ChatMessageKind,
  ChatSenderRole,
  ChatStatus,
} from "../../generated/prisma/enums";
import { CHAT_LAST_MESSAGE_PREVIEW } from "./chat.config";
import { isOnDuty } from "./chat.scope";

// DTO của chat (design live-chat 2.2). Phía khách KHÔNG nhận id của nhân viên / Quản lý; phía nhân
// viên nhận đủ. Nội dung tin trả nguyên văn (không escape, không HTML): web render dạng text (BR-10).

export type SenderView = { id?: number; name: string; role: "CUSTOMER" | "STAFF" | "ADMIN" };

export type MessageDto = {
  id: number;
  conversationId: number;
  kind: ChatMessageKind;
  text: string;
  // Chỉ có ở tin SYSTEM: CLOSED_BY_CUSTOMER, CLOSED_BY_STAFF, CLOSED_INACTIVE, CUSTOMER_DEACTIVATED
  systemCode?: string;
  sender: SenderView | null;
  clientMsgId: string | null;
  createdAt: string;
};

export type Audience = "customer" | "staff";

export const UNKNOWN_SENDER = "Người dùng";

export const toMessageDto = (
  row: Pick<
    ChatMessage,
    | "id"
    | "conversationId"
    | "kind"
    | "body"
    | "senderId"
    | "senderRole"
    | "clientMsgId"
    | "createdAt"
  >,
  names: ReadonlyMap<number, string>,
  audience: Audience,
): MessageDto => {
  const system = row.kind === "SYSTEM";
  const role = row.senderRole === "SYSTEM" ? null : row.senderRole;
  const sender: SenderView | null =
    role === null || row.senderId === null
      ? null
      : {
          // Khách không nhận id của nhân viên / Quản lý (tin của chính mình thì nhận)
          ...(audience === "staff" || role === "CUSTOMER" ? { id: row.senderId } : {}),
          name: names.get(row.senderId) ?? UNKNOWN_SENDER,
          role,
        };
  return {
    id: row.id,
    conversationId: row.conversationId,
    kind: row.kind,
    text: system ? "" : row.body,
    ...(system ? { systemCode: row.body } : {}),
    sender,
    clientMsgId: row.clientMsgId,
    createdAt: row.createdAt.toISOString(),
  };
};

// Bản gửi cho khách từ bản của nhân viên (sự kiện real-time dựng một lần rồi suy ra bản còn lại)
export const forCustomer = (dto: MessageDto): MessageDto => {
  if (!dto.sender || dto.sender.role === "CUSTOMER") return dto;
  const { id: _id, ...sender } = dto.sender;
  return { ...dto, sender };
};

export type VenueView = { id: number; name: string; openTime: string; closeTime: string };

export type ConversationDto = {
  id: number;
  status: ChatStatus;
  closeReason: ChatCloseReason | null;
  venue: VenueView;
  onDuty: boolean;
  openedOffDuty: boolean;
  createdAt: string;
  closedAt: string | null;
  lastMessageAt: string;
  customerLastReadId: number;
  staffLastReadId: number;
  unread: number;
  // Bản demo công khai: khung chat của Khách demo hiện dòng cảnh báo (BR-19)
  demoNotice: boolean;
};

export type ConversationRow = Pick<
  ChatConversation,
  | "id"
  | "status"
  | "closeReason"
  | "openedOffDuty"
  | "createdAt"
  | "closedAt"
  | "lastMessageAt"
  | "customerLastReadId"
  | "staffLastReadId"
> & { venue: VenueView };

export const toConversationDto = (
  row: ConversationRow,
  opts: { unread: number; now: Date; demoNotice?: boolean },
): ConversationDto => ({
  id: row.id,
  status: row.status,
  closeReason: row.closeReason,
  venue: {
    id: row.venue.id,
    name: row.venue.name,
    openTime: row.venue.openTime,
    closeTime: row.venue.closeTime,
  },
  onDuty: isOnDuty(row.venue, opts.now),
  openedOffDuty: row.openedOffDuty,
  createdAt: row.createdAt.toISOString(),
  closedAt: row.closedAt?.toISOString() ?? null,
  lastMessageAt: row.lastMessageAt.toISOString(),
  customerLastReadId: row.customerLastReadId,
  staffLastReadId: row.staffLastReadId,
  unread: opts.unread,
  demoNotice: opts.demoNotice ?? false,
});

export type LastMessageView = {
  kind: ChatMessageKind;
  text: string;
  systemCode?: string;
  senderRole: ChatSenderRole;
  createdAt: string;
};

// Cắt không để đứt giữa một cặp surrogate (emoji)
const HIGH_SURROGATE_END = /[\uD800-\uDBFF]$/;
const preview = (s: string): string => {
  const cut = s.slice(0, CHAT_LAST_MESSAGE_PREVIEW);
  return s.length > cut.length && HIGH_SURROGATE_END.test(cut) ? cut.slice(0, -1) : cut;
};

// Dòng "tin cuối" của danh sách: cắt 80 ký tự; tin SYSTEM trả mã (text rỗng như MessageDto)
export const toLastMessage = (
  row: Pick<ChatMessage, "kind" | "body" | "senderRole" | "createdAt">,
): LastMessageView => ({
  kind: row.kind,
  text: row.kind === "SYSTEM" ? "" : preview(row.body),
  ...(row.kind === "SYSTEM" ? { systemCode: row.body } : {}),
  senderRole: row.senderRole,
  createdAt: row.createdAt.toISOString(),
});
