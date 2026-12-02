import type { Prisma } from "../../generated/prisma/client";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isUniqueViolation } from "../../lib/prismaErrors";
import { withDeadlockRetry } from "../../lib/transaction";
import { loadUserNames } from "../../lib/userNames";
import {
  CHAT_HISTORY_DAYS,
  CHAT_HISTORY_PAGE_SIZE,
  CHAT_MAX_NEW_PER_DAY,
  CHAT_VENUE_LIST_MAX,
  DAY_MS,
} from "./chat.config";
import {
  closeAndPublish,
  closeInactive,
  isStale,
  refOf,
  venueSelect,
  type VenueRow,
} from "./chat.core";
import { chatAlreadyOpen, chatDailyLimit, chatVenueUnavailable } from "./chat.errors";
import { publishChat } from "./chat.events";
import type { CreateConversationInput } from "./chat.schema";
import { type ChatActor, isOnDuty } from "./chat.scope";
import { CLIENT_MSG_INDEX, clientMsgIdUsed } from "./chat.send.service";
import { countUnread, dtoOf } from "./chat.service";
import {
  type ConversationDto,
  type MessageDto,
  toConversationDto,
  toLastMessage,
  toMessageDto,
} from "./chat.view";

// Phía khách: bắt đầu chat, tạo cuộc, lịch sử, unread, đóng khi khách bị ngừng (design live-chat
// 2.2, 2.8). `now` chỉ để test cố định giờ.

// Tên unique index giữ "mỗi khách 1 cuộc mở" (migration live_chat)
const OPEN_CUSTOMER_INDEX = "chat_conversations_open_customer_id_key";

// ----- GET /api/chat/start -----

export const getStart = async (actor: ChatActor, venueSlug: string | undefined, now?: Date) => {
  const t = now ?? new Date();
  const viewer = await loadDemoViewer(actor.userId);
  let open = await prisma.chatConversation.findFirst({
    where: { customerId: actor.userId, status: "OPEN" },
    include: { venue: { select: venueSelect } },
  });
  if (open && isStale(open.lastMessageAt, t)) {
    await closeInactive(open.id, now);
    open = null;
  }
  const [venues, createdToday] = await Promise.all([
    prisma.venue.findMany({
      where: { isActive: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: CHAT_VENUE_LIST_MAX,
      select: venueSelect,
    }),
    prisma.chatConversation.count({
      where: { customerId: actor.userId, createdAt: { gte: new Date(t.getTime() - DAY_MS) } },
    }),
  ]);
  return {
    data: {
      current: open ? await dtoOf(actor, open, t, viewer.isDemo) : null,
      suggestedVenueId: await suggestVenueId(actor.userId, venueSlug, t),
      venues: venues.map((v) => ({
        id: v.id,
        name: v.name,
        slug: v.slug,
        openTime: v.openTime,
        closeTime: v.closeTime,
        onDuty: isOnDuty(v, t),
      })),
      remainingToday: Math.max(0, CHAT_MAX_NEW_PER_DAY - createdToday),
      demoNotice: viewer.isDemo,
    },
  };
};

// BR-04: cụm của trang đang xem → cụm của đơn sắp tới gần nhất → đơn đã qua gần nhất (bỏ đơn đã
// huỷ, chỉ cụm đang hoạt động) → null
const suggestVenueId = async (
  userId: number,
  venueSlug: string | undefined,
  now: Date,
): Promise<number | null> => {
  if (venueSlug) {
    const venue = await prisma.venue.findFirst({
      where: { slug: venueSlug, isActive: true },
      select: { id: true },
    });
    if (venue) return venue.id;
  }
  const base = {
    userId,
    status: { not: "CANCELLED" },
    court: { venue: { isActive: true } },
  } as const;
  const select = { court: { select: { venueId: true } } } as const;
  const upcoming = await prisma.booking.findFirst({
    where: { ...base, startAt: { gte: now } },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    select,
  });
  if (upcoming) return upcoming.court.venueId;
  const past = await prisma.booking.findFirst({
    where: { ...base, startAt: { lt: now } },
    orderBy: [{ startAt: "desc" }, { id: "desc" }],
    select,
  });
  return past?.court.venueId ?? null;
};

// ----- POST /api/chat/conversations -----

// Một transaction: cuộc → (tóm tắt) → tin đầu → cập nhật last_*. Câu đầu chạm unique
// open_customer_id nếu khách đã có cuộc mở. created_at đọc lúc bắt đầu transaction (trừ khi test
// truyền `now`); không có khoá dòng cuộc vì cuộc chưa tồn tại.
const insertConversationTx = async (
  tx: Prisma.TransactionClient,
  customerId: number,
  venue: VenueRow,
  input: CreateConversationInput,
  summary: string | null,
  now: Date | undefined,
) => {
  const at = now ?? new Date();
  const conv = await tx.chatConversation.create({
    data: {
      customerId,
      venueId: venue.id,
      status: "OPEN",
      openCustomerId: customerId,
      openedOffDuty: !isOnDuty(venue, at),
      lastMessageAt: at,
      createdAt: at,
    },
  });
  const rows = [];
  if (summary !== null) {
    rows.push(
      await tx.chatMessage.create({
        data: {
          conversationId: conv.id,
          senderId: customerId,
          senderRole: "CUSTOMER",
          kind: "SUMMARY",
          body: summary,
          createdAt: at,
        },
      }),
    );
  }
  const text = await tx.chatMessage.create({
    data: {
      conversationId: conv.id,
      senderId: customerId,
      senderRole: "CUSTOMER",
      kind: "TEXT",
      body: input.text,
      clientMsgId: input.clientMsgId,
      createdAt: at,
    },
  });
  rows.push(text);
  const updated = await tx.chatConversation.update({
    where: { id: conv.id },
    data: {
      lastMessageId: text.id,
      lastCustomerMessageId: text.id,
      customerLastReadId: text.id,
    },
  });
  return { conv: updated, rows };
};

export const createConversation = async (
  actor: ChatActor,
  input: CreateConversationInput,
  now?: Date,
): Promise<{ conversation: ConversationDto; messages: MessageDto[] }> => {
  const t = now ?? new Date();
  const venue = await prisma.venue.findFirst({
    where: { id: input.venueId, isActive: true },
    select: venueSelect,
  });
  if (!venue) throw chatVenueUnavailable();

  // 5 cuộc / 24 giờ kiểm TRƯỚC "đang có cuộc mở" (BR-06)
  const recent = await prisma.chatConversation.count({
    where: { customerId: actor.userId, createdAt: { gte: new Date(t.getTime() - DAY_MS) } },
  });
  if (recent >= CHAT_MAX_NEW_PER_DAY) throw chatDailyLimit();

  // Cuộc mở cũ đã quá 24 giờ thì đóng lười để khách mở cuộc mới được
  const stale = await prisma.chatConversation.findFirst({
    where: { customerId: actor.userId, status: "OPEN" },
    select: { id: true, lastMessageAt: true },
  });
  if (stale && isStale(stale.lastMessageAt, t)) await closeInactive(stale.id, now);

  const summary = input.summary?.length ? input.summary.join("\n") : null;
  let created;
  try {
    created = await withDeadlockRetry(
      () =>
        prisma.$transaction(
          (tx) => insertConversationTx(tx, actor.userId, venue, input, summary, now),
          LOCKING_TX_OPTIONS,
        ),
      { label: "chat.create" },
    );
  } catch (err) {
    if (isUniqueViolation(err, OPEN_CUSTOMER_INDEX)) {
      const open = await prisma.chatConversation.findFirst({
        where: { customerId: actor.userId, status: "OPEN" },
        select: { id: true },
      });
      if (open) throw chatAlreadyOpen(open.id);
    }
    // clientMsgId đã dùng cho tin khác của chính người này: 400, không phải 409 / 500
    if (isUniqueViolation(err, CLIENT_MSG_INDEX)) throw clientMsgIdUsed();
    throw err;
  }

  const names = await loadUserNames([actor.userId]);
  const ref = refOf(created.conv);
  const staffMessages = created.rows.map((r) => toMessageDto(r, names, "staff"));
  publishChat({
    type: "conversation",
    conv: ref,
    action: "created",
    status: "OPEN",
    closeReason: null,
  });
  for (const message of staffMessages) publishChat({ type: "message", conv: ref, message });
  const viewer = await loadDemoViewer(actor.userId);
  return {
    conversation: toConversationDto(
      { ...created.conv, venue },
      { unread: 0, now: t, demoNotice: viewer.isDemo },
    ),
    messages: created.rows.map((r) => toMessageDto(r, names, "customer")),
  };
};

// ----- GET unread, lịch sử -----

export const getCustomerUnread = async (actor: ChatActor) => {
  const open = await prisma.chatConversation.findFirst({
    where: { customerId: actor.userId, status: "OPEN" },
    select: { id: true, customerLastReadId: true, staffLastReadId: true },
  });
  if (!open) return { data: { conversationId: null, count: 0 } };
  return { data: { conversationId: open.id, count: await countUnread("customer", open) } };
};

export const listHistory = async (actor: ChatActor, cursor: number | undefined, now?: Date) => {
  const t = now ?? new Date();
  const rows = await prisma.chatConversation.findMany({
    where: {
      customerId: actor.userId,
      status: "CLOSED",
      closedAt: { gte: new Date(t.getTime() - CHAT_HISTORY_DAYS * DAY_MS) },
      ...(cursor ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: "desc" },
    take: CHAT_HISTORY_PAGE_SIZE + 1,
    include: { venue: { select: { id: true, name: true } } },
  });
  const hasMore = rows.length > CHAT_HISTORY_PAGE_SIZE;
  const page = rows.slice(0, CHAT_HISTORY_PAGE_SIZE);
  // Tin cuối để xem trước: tin chữ cuối của một trong hai bên (không phải dòng SYSTEM)
  const lastIds = page.map((c) =>
    Math.max(c.lastCustomerMessageId ?? 0, c.lastStaffMessageId ?? 0),
  );
  const lasts = await prisma.chatMessage.findMany({ where: { id: { in: lastIds } } });
  const byId = new Map(lasts.map((m) => [m.id, m]));
  return {
    data: page.map((c, i) => {
      const last = byId.get(lastIds[i] ?? 0);
      return {
        id: c.id,
        venue: c.venue,
        createdAt: c.createdAt.toISOString(),
        closedAt: c.closedAt?.toISOString() ?? null,
        closeReason: c.closeReason,
        lastMessage: last ? toLastMessage(last) : null,
      };
    }),
    meta: { nextCursor: hasMore && page.length > 0 ? (page[page.length - 1]?.id ?? null) : null },
  };
};

// ----- Ngừng khách (ADR-0012, design 2.8) -----

// Gọi SAU khi transaction ngừng khách commit (ngoài transaction). Lỗi ở đây không làm hỏng việc
// ngừng: job dọn dẹp đóng bù cuộc mở của khách is_active = 0.
export const closeChatsOfCustomer = async (userId: number, now?: Date): Promise<number> => {
  const open = await prisma.chatConversation.findMany({
    where: { customerId: userId, status: "OPEN" },
    select: { id: true },
  });
  let closed = 0;
  for (const { id } of open) {
    const result = await closeAndPublish(id, {
      reason: "CUSTOMER_DEACTIVATED",
      systemCode: "CUSTOMER_DEACTIVATED",
      closedById: null,
      now,
    });
    if (result.kind === "closed") closed++;
  }
  return closed;
};
