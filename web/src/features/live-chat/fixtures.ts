import type { ChatMessage, Conversation, InboxItem, StaffConversation, StartData } from "./types";

// Dữ liệu mẫu của live-chat dùng cho test và Storybook (không import vào mã chạy thật).

export const VENUE = { id: 1, name: "Ánh Dương", openTime: "06:00", closeTime: "23:00" };

export const message = (id: number, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  conversationId: 10,
  kind: "TEXT",
  text: `tin ${id}`,
  sender: { name: "Khách A", role: "CUSTOMER", id: 5 },
  clientMsgId: null,
  createdAt: "2026-12-01T03:00:00.000Z",
  ...over,
});

export const staffMessage = (id: number, over: Partial<ChatMessage> = {}): ChatMessage =>
  message(id, { sender: { name: "Lan", role: "STAFF" }, ...over });

export const conversation = (over: Partial<Conversation> = {}): Conversation => ({
  id: 10,
  status: "OPEN",
  closeReason: null,
  venue: VENUE,
  onDuty: true,
  openedOffDuty: false,
  createdAt: "2026-12-01T03:00:00.000Z",
  closedAt: null,
  lastMessageAt: "2026-12-01T03:00:00.000Z",
  customerLastReadId: 0,
  staffLastReadId: 0,
  unread: 0,
  demoNotice: false,
  ...over,
});

export const staffConversation = (over: Partial<StaffConversation> = {}): StaffConversation => ({
  ...conversation(),
  venue: { ...VENUE, slug: "anh-duong" },
  customer: { id: 5, name: "Khách A", phone: "0901234567", contactMasked: false },
  ...over,
});

export const startData = (over: Partial<StartData> = {}): StartData => ({
  current: null,
  suggestedVenueId: 1,
  venues: [
    { ...VENUE, slug: "anh-duong", onDuty: true },
    {
      id: 2,
      name: "Sao Mai",
      slug: "sao-mai",
      openTime: "06:00",
      closeTime: "24:00",
      onDuty: false,
    },
  ],
  remainingToday: 5,
  demoNotice: false,
  ...over,
});

export const inboxItem = (over: Partial<InboxItem> = {}): InboxItem => ({
  id: 10,
  status: "OPEN",
  venue: { id: 1, name: "Ánh Dương" },
  customer: { id: 5, name: "Khách A" },
  lastMessage: {
    kind: "TEXT",
    text: "Sân còn trống không?",
    senderRole: "CUSTOMER",
    createdAt: "2026-12-01T03:00:00.000Z",
  },
  unread: 0,
  openedOffDuty: false,
  lastMessageAt: "2026-12-01T03:00:00.000Z",
  ...over,
});
