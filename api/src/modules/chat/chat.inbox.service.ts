import { Prisma } from "../../generated/prisma/client";
import { clampPage } from "../../lib/pagination";
import { prisma } from "../../lib/prisma";
import { CHAT_INBOX_PAGE_SIZE } from "./chat.config";
import type { InboxQuery } from "./chat.schema";
import { type ChatActor, conversationScopeWhere } from "./chat.scope";
import { viewerOf } from "./chat.service";
import { toLastMessage } from "./chat.view";

// Hộp thư của nhân viên / Quản lý (design live-chat 2.2). Phạm vi: staff_venues (ADR-0011), Quản lý
// mọi cụm, viewer demo chỉ khách seed (TQ-1). Chỉ đọc, không transaction.

type UnreadRow = { conversationId: number; cnt: bigint | number };

// GET /api/staff/inbox/conversations
export const listInbox = async (actor: ChatActor, query: InboxQuery) => {
  const viewer = await viewerOf(actor);
  const where: Prisma.ChatConversationWhereInput = {
    AND: [
      conversationScopeWhere(actor, viewer),
      // venueId ngoài phạm vi → AND với phạm vi cho danh sách rỗng, không lỗi (không lộ số lượng)
      { status: query.status, ...(query.venueId ? { venueId: query.venueId } : {}) },
    ],
  };
  const total = await prisma.chatConversation.count({ where });
  const { totalPages, actualPage } = clampPage(query.page, total, CHAT_INBOX_PAGE_SIZE);
  const rows = await prisma.chatConversation.findMany({
    where,
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
    skip: (actualPage - 1) * CHAT_INBOX_PAGE_SIZE,
    take: CHAT_INBOX_PAGE_SIZE,
    include: {
      venue: { select: { id: true, name: true } },
      customer: { select: { id: true, name: true } },
    },
  });
  const ids = rows.map((r) => r.id);
  const lastIds = rows.flatMap((r) => (r.lastMessageId === null ? [] : [r.lastMessageId]));
  const [lasts, unreadRows] = await Promise.all([
    lastIds.length ? prisma.chatMessage.findMany({ where: { id: { in: lastIds } } }) : [],
    ids.length
      ? prisma.$queryRaw<UnreadRow[]>(Prisma.sql`
          SELECT c.id AS conversationId, COUNT(m.id) AS cnt
          FROM chat_conversations c
          LEFT JOIN chat_messages m ON m.conversation_id = c.id AND m.id > c.staff_last_read_id
            AND m.sender_role = 'CUSTOMER' AND m.kind = 'TEXT'
          WHERE c.id IN (${Prisma.join(ids)})
          GROUP BY c.id`)
      : [],
  ]);
  const lastById = new Map(lasts.map((m) => [m.id, m]));
  const unreadById = new Map(unreadRows.map((u) => [u.conversationId, Number(u.cnt)]));
  return {
    data: rows.map((r) => {
      const last = r.lastMessageId === null ? undefined : lastById.get(r.lastMessageId);
      return {
        id: r.id,
        status: r.status,
        venue: r.venue,
        // Danh sách không có SĐT; chi tiết mới có (BR-17)
        customer: { id: r.customer.id, name: r.customer.name },
        lastMessage: last ? toLastMessage(last) : null,
        unread: unreadById.get(r.id) ?? 0,
        openedOffDuty: r.openedOffDuty,
        lastMessageAt: r.lastMessageAt.toISOString(),
      };
    }),
    meta: { page: actualPage, pageSize: CHAT_INBOX_PAGE_SIZE, total, totalPages },
  };
};

// GET /api/staff/inbox/unread – số CUỘC (không phải số tin) đang mở có tin khách chưa đọc
export const getInboxUnread = async (actor: ChatActor) => {
  const viewer = await viewerOf(actor);
  const conversations = await prisma.chatConversation.count({
    where: {
      AND: [
        conversationScopeWhere(actor, viewer),
        {
          status: "OPEN",
          lastCustomerMessageId: { gt: prisma.chatConversation.fields.staffLastReadId },
        },
      ],
    },
  });
  return { data: { conversations } };
};
