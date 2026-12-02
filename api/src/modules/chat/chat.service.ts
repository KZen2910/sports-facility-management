import type { ChatConversation } from "../../generated/prisma/client";
import { hidesContactOf } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { maskPhone } from "../../lib/maskContact";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import {
  type ConversationWithVenue,
  closeAndPublish,
  closeInactive,
  isCustomer,
  isStale,
  loadScoped,
} from "./chat.core";
import { chatClosed, chatNotFound } from "./chat.errors";
import type { MessagesQuery } from "./chat.schema";
import type { ChatActor } from "./chat.scope";
import { type ConversationDto, toConversationDto, toMessageDto } from "./chat.view";

// Phần dùng chung của chat (design live-chat 2.2): đọc chi tiết, đọc tin, kết thúc cuộc. Phía khách
// ở chat.customer.service.ts, gửi tin / đã đọc / đang gõ ở chat.send.service.ts, Hộp thư ở
// chat.inbox.service.ts. Mọi hàm nhận `actor`; phạm vi dựng ở chat.scope.ts, ngoài phạm vi → 404
// CHAT_NOT_FOUND. `now` chỉ để test cố định giờ; không truyền thì đọc đồng hồ thật.

export const audienceOf = (actor: ChatActor) => (isCustomer(actor) ? "customer" : "staff");

// Như loadScoped nhưng cuộc quá 24 giờ không có tin chữ thì đóng lười rồi đọc lại (BR-06)
export const loadFresh = async (actor: ChatActor, id: number, now?: Date) => {
  const loaded = await loadScoped(actor, id);
  if (loaded.conv.status === "OPEN" && isStale(loaded.conv.lastMessageAt, now ?? new Date())) {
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

export const dtoOf = async (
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

// ----- GET chi tiết cuộc (khách và Hộp thư) -----

export const getConversation = async (actor: ChatActor, id: number, now?: Date) => {
  const at = now ?? new Date();
  const { conv, viewer } = await loadFresh(actor, id, now);
  const dto = await dtoOf(
    actor,
    conv,
    at,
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

// ----- POST close -----

export const closeConversation = async (actor: ChatActor, id: number, now?: Date) => {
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
  return { data: await dtoOf(actor, after, now ?? new Date()) };
};
