import { env } from "../../config/env";
import { Prisma } from "../../generated/prisma/client";
import type { ChatCloseReason, ChatStatus, Role } from "../../generated/prisma/enums";
import { emailSet, isDemoAccount } from "../../lib/demoViewer";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { isTrue } from "../../lib/rawSql";
import { SEED_ACCOUNT_EMAILS } from "../../lib/seedAccounts";
import { hub, type StreamClient } from "../../lib/realtime/hub";
import { isStaffRole } from "./chat.scope";
import { type MessageDto, forCustomer } from "./chat.view";

// Phát sự kiện chat tới các luồng SSE đang mở (design live-chat 2.4, ADR-0017).
//
// QUY TẮC GỌI (như notify() của ADR-0014): chỉ gọi SAU khi transaction đã commit – NGOÀI
// callback prisma.$transaction và SAU withDeadlockRetry – và chỉ trên nhánh thành công. Đồng bộ,
// KHÔNG await, KHÔNG ném lỗi: mọi promise có .catch; lỗi chỉ ghi log (không có nội dung tin).
// Chữ ký publishChat(event) là ranh giới ổn định: nhiều instance thì thay ruột bằng Redis pub/sub.

export type ConvRef = { id: number; customerId: number; venueId: number };

export type ChatEvent =
  // `message` là bản của NHÂN VIÊN (có sender.id); bản của khách suy ra bằng forCustomer
  | { type: "message"; conv: ConvRef; message: MessageDto }
  | { type: "read"; conv: ConvRef; side: "customer" | "staff"; upToId: number }
  | {
      type: "typing";
      conv: ConvRef;
      side: "customer" | "staff";
      senderId: number;
      senderName: string;
    }
  | {
      type: "conversation";
      conv: ConvRef;
      action: "created" | "closed";
      status: ChatStatus;
      closeReason: ChatCloseReason | null;
    };

type RecipientRow = {
  id: number;
  role: Role;
  tokenVersion: number;
  isActive: unknown;
  email: string;
  inScope: unknown;
};

// Người có thể nhận: khách của cuộc + mọi STAFF / ADMIN đang nối (hub không biết cụm nào)
const potentialClients = (conv: ConvRef): StreamClient[] =>
  hub.clients().filter((c) => c.userId === conv.customerId || isStaffRole(c.role));

// MỘT câu đọc thường cho cả lô (không N+1 theo số luồng): tài khoản còn hoạt động, token_version, và
// có quyền với cuộc này không (khách của cuộc, hoặc ADMIN, hoặc có dòng staff_venues của cụm) –
// ADR-0011: gỡ cụm có hiệu lực ngay ở sự kiện kế tiếp.
const loadRecipients = (ids: number[], conv: ConvRef): Promise<RecipientRow[]> =>
  prisma.$queryRaw<RecipientRow[]>(Prisma.sql`
    SELECT u.id, u.role, u.token_version AS tokenVersion, u.is_active AS isActive, u.email,
      (u.id = ${conv.customerId} OR u.role = 'ADMIN' OR EXISTS (
        SELECT 1 FROM staff_venues sv WHERE sv.user_id = u.id AND sv.venue_id = ${conv.venueId}
      )) AS inScope
    FROM users u
    WHERE u.id IN (${Prisma.join(ids)})`);

const payloadFor = (
  event: ChatEvent,
  toCustomer: boolean,
): { event: string; id?: number; data: unknown } | null => {
  switch (event.type) {
    case "message": {
      const message = toCustomer ? forCustomer(event.message) : event.message;
      return {
        event: "message",
        id: message.id,
        data: { ...message, venueId: event.conv.venueId },
      };
    }
    case "read":
      return {
        event: "read",
        data: { conversationId: event.conv.id, side: event.side, upToId: event.upToId },
      };
    case "typing":
      return {
        event: "typing",
        data: {
          conversationId: event.conv.id,
          side: event.side,
          // Khách thấy "Nhân viên đang gõ…" (không biết tên); nhân viên thấy tên người đang gõ
          name: toCustomer && event.side === "staff" ? null : event.senderName,
        },
      };
    case "conversation":
      return {
        event: "conversation",
        data: {
          conversationId: event.conv.id,
          action: event.action,
          status: event.status,
          closeReason: event.closeReason,
        },
      };
  }
};

const deliver = async (event: ChatEvent): Promise<void> => {
  const { conv } = event;
  const candidates = potentialClients(conv);
  // Không ai đang nối thì không chạy câu SQL nào
  if (candidates.length === 0) return;

  const demoEmails = emailSet(env.DEMO_READONLY_EMAILS);
  const demoOn = demoEmails.size > 0;
  const ids = [...new Set(candidates.map((c) => c.userId))];
  // Bản demo: cần email khách của cuộc để biết khách seed hay khách thật (TQ-1)
  if (demoOn && !ids.includes(conv.customerId)) ids.push(conv.customerId);
  const rows = new Map((await loadRecipients(ids, conv)).map((r) => [r.id, r]));

  const seedEmails = emailSet(SEED_ACCOUNT_EMAILS);
  const customerEmail = rows.get(conv.customerId)?.email.toLowerCase();
  const customerIsSeed = customerEmail !== undefined && seedEmails.has(customerEmail);

  const customerIds: number[] = [];
  const staffIds: number[] = [];
  for (const client of candidates) {
    const row = rows.get(client.userId);
    // Tài khoản bị ngừng / xoá, hoặc đổi mật khẩu sau khi mở luồng: báo hết phiên rồi đóng
    if (!row || !isTrue(row.isActive) || row.tokenVersion !== client.tokenVersion) {
      hub.close(client, { event: "session-expired" });
      continue;
    }
    if (!isTrue(row.inScope)) continue;
    if (client.userId === conv.customerId) {
      customerIds.push(client.userId);
      continue;
    }
    // Viewer demo (Nhân viên / Quản lý) chỉ nhận sự kiện của khách seed
    if (demoOn && !customerIsSeed && isDemoAccount(row, demoEmails, seedEmails)) continue;
    // Người đang gõ không nhận chính "đang gõ" của mình (các tab khác của họ cũng bỏ qua)
    if (event.type === "typing" && client.userId === event.senderId) continue;
    staffIds.push(client.userId);
  }

  const toCustomer = payloadFor(event, true);
  const toStaff = payloadFor(event, false);
  if (toCustomer && customerIds.length > 0) {
    if (!(event.type === "typing" && customerIds.includes(event.senderId))) {
      hub.send(customerIds, toCustomer);
    }
  }
  if (toStaff && staffIds.length > 0) hub.send(staffIds, toStaff);
};

const errorName = (err: unknown): string => (err instanceof Error ? err.name : "unknown");

export const publishChat = (event: ChatEvent): void => {
  try {
    void deliver(event).catch((err: unknown) => {
      logger.warn(`[chat] phát sự kiện ${event.type} thất bại: ${errorName(err)}`);
    });
  } catch (err) {
    try {
      logger.warn(`[chat] phát sự kiện ${event.type} thất bại: ${errorName(err)}`);
    } catch {
      // bỏ qua: không bao giờ để lỗi real-time làm hỏng request ghi
    }
  }
};
