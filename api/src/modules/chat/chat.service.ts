import type { ChatConversation } from "../../generated/prisma/client";
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { NOT_DEMO, type DemoViewer, hidesContactOf } from "../../lib/demoViewer";
import { badRequest } from "../../lib/errors";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { maskPhone } from "../../lib/maskContact";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isUniqueViolation } from "../../lib/prismaErrors";
import { withDeadlockRetry } from "../../lib/transaction";
import { loadUserNames } from "../../lib/userNames";
import {
  CHAT_HISTORY_DAYS,
  CHAT_HISTORY_PAGE_SIZE,
  CHAT_MAX_NEW_PER_DAY,
  CHAT_TYPING_THROTTLE_MS,
  CHAT_VENUE_LIST_MAX,
  DAY_MS,
} from "./chat.config";
import {
  closeAndPublish,
  closeInTx,
  closeInactive,
  isStale,
  lockConversation,
  publishClosed,
  refOf,
} from "./chat.core";
import {
  chatAlreadyOpen,
  chatClosed,
  chatDailyLimit,
  chatNotFound,
  chatVenueUnavailable,
} from "./chat.errors";
import { publishChat } from "./chat.events";
import type { CreateConversationInput, MessagesQuery, SendMessageInput } from "./chat.schema";
import { type ChatActor, conversationScopeWhere, isOnDuty } from "./chat.scope";
import {
  type ConversationDto,
  type MessageDto,
  toConversationDto,
  toLastMessage,
  toMessageDto,
} from "./chat.view";

// Phía khách và phần dùng chung của chat (design live-chat 2.2). Mọi hàm nhận `actor` và dựng phạm
// vi ở chat.scope.ts; ngoài phạm vi → 404 CHAT_NOT_FOUND. Hàm nhận `now` để test cố định giờ.

const venueSelect = {
  id: true,
  name: true,
  slug: true,
  openTime: true,
  closeTime: true,
  isActive: true,
} as const;

type VenueRow = Prisma.VenueGetPayload<{ select: typeof venueSelect }>;
export type ConversationWithVenue = ChatConversation & { venue: VenueRow };

const isCustomer = (actor: ChatActor): boolean => actor.role === Role.CUSTOMER;
const audienceOf = (actor: ChatActor) => (isCustomer(actor) ? "customer" : "staff");
const senderRoleOf = (actor: ChatActor) =>
  (actor.role === Role.ADMIN ? "ADMIN" : actor.role === Role.STAFF ? "STAFF" : "CUSTOMER") as
    "CUSTOMER" | "STAFF" | "ADMIN";

export const viewerOf = (actor: ChatActor): Promise<DemoViewer> =>
  isCustomer(actor) ? Promise.resolve(NOT_DEMO) : loadDemoViewer(actor.userId);

// Cuộc trong phạm vi của người gọi; không có → 404 (cùng body với "không tồn tại")
export const loadScoped = async (
  actor: ChatActor,
  id: number,
  viewer?: DemoViewer,
): Promise<{ conv: ConversationWithVenue; viewer: DemoViewer }> => {
  const v = viewer ?? (await viewerOf(actor));
  const conv = await prisma.chatConversation.findFirst({
    where: { id, ...conversationScopeWhere(actor, v) },
    include: { venue: { select: venueSelect } },
  });
  if (!conv) throw chatNotFound();
  return { conv, viewer: v };
};

// Như loadScoped nhưng cuộc quá 24 giờ không có tin chữ thì đóng lười rồi đọc lại (BR-06)
const loadFresh = async (actor: ChatActor, id: number, now: Date) => {
  const loaded = await loadScoped(actor, id);
  if (loaded.conv.status === "OPEN" && isStale(loaded.conv.lastMessageAt, now)) {
    await closeInactive(id, now);
    return loadScoped(actor, id, loaded.viewer);
  }
  return loaded;
};

export const countUnread = (
  side: "customer" | "staff",
  conv: Pick<ChatConversation, "id" | "customerLastReadId" | "staffLastReadId">,
): Promise<number> =>
  prisma.chatMessage.count({
    where:
      side === "customer"
        ? {
            conversationId: conv.id,
            senderRole: { in: ["STAFF", "ADMIN"] },
            kind: "TEXT",
            id: { gt: conv.customerLastReadId },
          }
        : {
            conversationId: conv.id,
            senderRole: "CUSTOMER",
            kind: "TEXT",
            id: { gt: conv.staffLastReadId },
          },
  });

const dtoOf = async (
  actor: ChatActor,
  conv: ConversationWithVenue,
  now: Date,
  demoNotice = false,
): Promise<ConversationDto> =>
  toConversationDto(conv, {
    unread: await countUnread(isCustomer(actor) ? "customer" : "staff", conv),
    now,
    demoNotice,
  });

// ----- GET /api/chat/start -----

export const getStart = async (
  actor: ChatActor,
  venueSlug: string | undefined,
  now = new Date(),
) => {
  const viewer = await loadDemoViewer(actor.userId);
  let open = await prisma.chatConversation.findFirst({
    where: { customerId: actor.userId, status: "OPEN" },
    include: { venue: { select: venueSelect } },
  });
  if (open && isStale(open.lastMessageAt, now)) {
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
      where: { customerId: actor.userId, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
    }),
  ]);
  return {
    data: {
      current: open ? await dtoOf(actor, open, now, viewer.isDemo) : null,
      suggestedVenueId: await suggestVenueId(actor.userId, venueSlug, now),
      venues: venues.map((v) => ({
        id: v.id,
        name: v.name,
        slug: v.slug,
        openTime: v.openTime,
        closeTime: v.closeTime,
        onDuty: isOnDuty(v, now),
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

export const createConversation = async (
  actor: ChatActor,
  input: CreateConversationInput,
  now = new Date(),
): Promise<{ conversation: ConversationDto; messages: MessageDto[] }> => {
  const venue = await prisma.venue.findFirst({
    where: { id: input.venueId, isActive: true },
    select: venueSelect,
  });
  if (!venue) throw chatVenueUnavailable();

  // 5 cuộc / 24 giờ kiểm TRƯỚC "đang có cuộc mở" (BR-06)
  const recent = await prisma.chatConversation.count({
    where: { customerId: actor.userId, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
  });
  if (recent >= CHAT_MAX_NEW_PER_DAY) throw chatDailyLimit();

  // Cuộc mở cũ đã quá 24 giờ thì đóng lười để khách mở cuộc mới được
  const stale = await prisma.chatConversation.findFirst({
    where: { customerId: actor.userId, status: "OPEN" },
    select: { id: true, lastMessageAt: true },
  });
  if (stale && isStale(stale.lastMessageAt, now)) await closeInactive(stale.id, now);

  const summary = input.summary?.length ? input.summary.join("\n") : null;
  let created;
  try {
    created = await withDeadlockRetry(
      () =>
        prisma.$transaction(async (tx) => {
          // Unique open_customer_id giữ "mỗi khách 1 cuộc mở"; request thua ném P2002 ở câu đầu
          const conv = await tx.chatConversation.create({
            data: {
              customerId: actor.userId,
              venueId: venue.id,
              status: "OPEN",
              openCustomerId: actor.userId,
              openedOffDuty: !isOnDuty(venue, now),
              lastMessageAt: now,
              createdAt: now,
            },
          });
          const rows = [];
          if (summary !== null) {
            rows.push(
              await tx.chatMessage.create({
                data: {
                  conversationId: conv.id,
                  senderId: actor.userId,
                  senderRole: "CUSTOMER",
                  kind: "SUMMARY",
                  body: summary,
                  createdAt: now,
                },
              }),
            );
          }
          const text = await tx.chatMessage.create({
            data: {
              conversationId: conv.id,
              senderId: actor.userId,
              senderRole: "CUSTOMER",
              kind: "TEXT",
              body: input.text,
              clientMsgId: input.clientMsgId,
              createdAt: now,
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
        }, LOCKING_TX_OPTIONS),
      { label: "chat.create" },
    );
  } catch (err) {
    if (isUniqueViolation(err)) {
      const open = await prisma.chatConversation.findFirst({
        where: { customerId: actor.userId, status: "OPEN" },
        select: { id: true },
      });
      if (open) throw chatAlreadyOpen(open.id);
    }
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
      { unread: 0, now, demoNotice: viewer.isDemo },
    ),
    messages: created.rows.map((r) => toMessageDto(r, names, "customer")),
  };
};

// ----- GET chi tiết cuộc (khách và Hộp thư) -----

export const getConversation = async (actor: ChatActor, id: number, now = new Date()) => {
  const { conv, viewer } = await loadFresh(actor, id, now);
  const dto = await dtoOf(
    actor,
    conv,
    now,
    isCustomer(actor) ? (await loadDemoViewer(actor.userId)).isDemo : false,
  );
  if (isCustomer(actor)) return { data: dto };
  const customer = await prisma.user.findUnique({
    where: { id: conv.customerId },
    select: { id: true, name: true, phone: true },
  });
  // Viewer demo thấy khách không phải tài khoản seed → che SĐT (BR-17); sau TQ-1 chỉ là phòng hờ
  const masked = hidesContactOf(viewer, conv.customerId);
  return {
    data: {
      ...dto,
      venue: { ...dto.venue, slug: conv.venue.slug },
      customer: {
        id: conv.customerId,
        name: customer?.name ?? "Khách hàng",
        phone: masked ? maskPhone(customer?.phone ?? null) : (customer?.phone ?? null),
        contactMasked: masked,
      },
    },
  };
};

// ----- GET tin -----

export const listMessages = async (actor: ChatActor, id: number, query: MessagesQuery) => {
  await loadScoped(actor, id);
  const rows = await prisma.chatMessage.findMany({
    where: { conversationId: id, ...(query.before ? { id: { lt: query.before } } : {}) },
    orderBy: { id: "desc" },
    take: query.limit + 1,
  });
  const hasMore = rows.length > query.limit;
  const page = rows.slice(0, query.limit).reverse();
  const names = await loadUserNames(page.flatMap((r) => (r.senderId === null ? [] : [r.senderId])));
  const audience = audienceOf(actor);
  return {
    data: page.map((r) => toMessageDto(r, names, audience)),
    meta: { hasMore, nextBefore: hasMore && page[0] ? page[0].id : null },
  };
};

// ----- POST gửi tin (design 2.5) -----

type SendOutcome =
  | { kind: "sent"; row: Prisma.ChatMessageGetPayload<object>; conv: ReturnType<typeof refOf> }
  | { kind: "duplicate"; row: Prisma.ChatMessageGetPayload<object> }
  | { kind: "closed" }
  | { kind: "inactive"; closed: Parameters<typeof publishClosed>[0] }
  | { kind: "missing" };

export const sendMessage = async (
  actor: ChatActor,
  id: number,
  input: SendMessageInput,
  now = new Date(),
): Promise<{ data: MessageDto; created: boolean }> => {
  await loadScoped(actor, id);
  const outcome = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx): Promise<SendOutcome> => {
        const locked = await lockConversation(tx, id);
        if (!locked) return { kind: "missing" };
        const dup = await tx.chatMessage.findFirst({
          where: { senderId: actor.userId, clientMsgId: input.clientMsgId },
        });
        if (dup) {
          if (dup.conversationId !== id) throw badRequest("Mã tin nhắn đã được dùng");
          return { kind: "duplicate", row: dup };
        }
        if (locked.status !== "OPEN") return { kind: "closed" };
        if (isStale(locked.lastMessageAt, now)) {
          const closed = await closeInTx(tx, locked, {
            reason: "INACTIVE",
            systemCode: "CLOSED_INACTIVE",
            closedById: null,
            now,
          });
          return closed.kind === "closed" ? { kind: "inactive", closed } : { kind: "closed" };
        }
        const row = await tx.chatMessage.create({
          data: {
            conversationId: id,
            senderId: actor.userId,
            senderRole: senderRoleOf(actor),
            kind: "TEXT",
            body: input.text,
            clientMsgId: input.clientMsgId,
            createdAt: now,
          },
        });
        // Người gửi coi như đã đọc tới tin của chính mình
        await tx.chatConversation.update({
          where: { id },
          data: isCustomer(actor)
            ? {
                lastMessageId: row.id,
                lastMessageAt: now,
                lastCustomerMessageId: row.id,
                customerLastReadId: row.id,
              }
            : {
                lastMessageId: row.id,
                lastMessageAt: now,
                lastStaffMessageId: row.id,
                staffLastReadId: row.id,
              },
        });
        return { kind: "sent", row, conv: refOf(locked) };
      }, LOCKING_TX_OPTIONS),
    { label: "chat.send" },
  );

  if (outcome.kind === "missing") throw chatNotFound();
  if (outcome.kind === "inactive") {
    publishClosed(outcome.closed, "INACTIVE");
    throw chatClosed();
  }
  if (outcome.kind === "closed") throw chatClosed();

  const names = await loadUserNames([actor.userId]);
  const audience = audienceOf(actor);
  if (outcome.kind === "duplicate") {
    return { data: toMessageDto(outcome.row, names, audience), created: false };
  }
  publishChat({
    type: "message",
    conv: outcome.conv,
    message: toMessageDto(outcome.row, names, "staff"),
  });
  return { data: toMessageDto(outcome.row, names, audience), created: true };
};

// ----- POST read -----

// Mốc đọc chỉ tăng (GREATEST) và bị chặn trên bằng last_message_id; chỉ phát `read` khi mốc tăng
export const markRead = async (actor: ChatActor, id: number, upToId: number): Promise<void> => {
  const { conv } = await loadScoped(actor, id);
  const customer = isCustomer(actor);
  const current = customer ? conv.customerLastReadId : conv.staffLastReadId;
  const target = Math.max(current, Math.min(upToId, conv.lastMessageId ?? 0));
  if (target <= current) return;
  if (customer) {
    await prisma.$executeRaw(
      Prisma.sql`UPDATE chat_conversations SET customer_last_read_id = GREATEST(customer_last_read_id, ${target}) WHERE id = ${id}`,
    );
  } else {
    await prisma.$executeRaw(
      Prisma.sql`UPDATE chat_conversations SET staff_last_read_id = GREATEST(staff_last_read_id, ${target}) WHERE id = ${id}`,
    );
  }
  publishChat({
    type: "read",
    conv: refOf(conv),
    side: customer ? "customer" : "staff",
    upToId: target,
  });
};

// ----- POST typing (không ghi DB) -----

const typingSeen = new Map<string, number>();
export const resetTypingThrottle = (): void => typingSeen.clear();

export const sendTyping = async (actor: ChatActor, id: number, now = new Date()): Promise<void> => {
  const { conv } = await loadFresh(actor, id, now);
  if (conv.status !== "OPEN") throw chatClosed();
  const key = `${id}:${actor.userId}`;
  const last = typingSeen.get(key);
  if (last !== undefined && now.getTime() - last < CHAT_TYPING_THROTTLE_MS) return;
  if (typingSeen.size > 5000) {
    for (const [k, t] of typingSeen)
      if (now.getTime() - t >= CHAT_TYPING_THROTTLE_MS) typingSeen.delete(k);
  }
  typingSeen.set(key, now.getTime());
  const names = await loadUserNames([actor.userId]);
  publishChat({
    type: "typing",
    conv: refOf(conv),
    side: isCustomer(actor) ? "customer" : "staff",
    senderId: actor.userId,
    senderName: names.get(actor.userId) ?? "Người dùng",
  });
};

// ----- POST close -----

export const closeConversation = async (actor: ChatActor, id: number, now = new Date()) => {
  const { conv } = await loadFresh(actor, id, now);
  if (conv.status !== "OPEN") throw chatClosed();
  const customer = isCustomer(actor);
  const result = await closeAndPublish(id, {
    reason: customer ? "CUSTOMER" : "STAFF",
    systemCode: customer ? "CLOSED_BY_CUSTOMER" : "CLOSED_BY_STAFF",
    closedById: actor.userId,
    now,
  });
  if (result.kind === "missing") throw chatNotFound();
  if (result.kind !== "closed") throw chatClosed();
  const { conv: after } = await loadScoped(actor, id);
  return { data: await dtoOf(actor, after, now) };
};

// ----- GET unread, lịch sử (khách) -----

export const getCustomerUnread = async (actor: ChatActor) => {
  const open = await prisma.chatConversation.findFirst({
    where: { customerId: actor.userId, status: "OPEN" },
    select: { id: true, customerLastReadId: true, staffLastReadId: true },
  });
  if (!open) return { data: { conversationId: null, count: 0 } };
  return { data: { conversationId: open.id, count: await countUnread("customer", open) } };
};

export const listHistory = async (
  actor: ChatActor,
  cursor: number | undefined,
  now = new Date(),
) => {
  const rows = await prisma.chatConversation.findMany({
    where: {
      customerId: actor.userId,
      status: "CLOSED",
      closedAt: { gte: new Date(now.getTime() - CHAT_HISTORY_DAYS * DAY_MS) },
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
export const closeChatsOfCustomer = async (userId: number, now = new Date()): Promise<number> => {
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
