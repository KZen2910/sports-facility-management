import { randomUUID } from "node:crypto";
import request from "supertest";
import { app } from "../src/app";
import { Role } from "../src/generated/prisma/enums";
import type { ChatCloseReason, ChatStatus } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { createCustomer } from "./bookingFixtures";
import { createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu cho test tích hợp live-chat (test-cases.md, mục "Dữ liệu dùng chung").
// Cụm: A Ánh Dương (06:00–23:00), C Sao Mai (06:00–23:00), B Bình Minh (NV-A, NV-B không được gán),
// E "Cụm-trống" (chưa gán nhân viên), X "Cụm-ngừng", D "Cụm-24" (00:00–24:00).
// NV-A gán A + C; NV-B chỉ C; NV-C không gán cụm nào; QL là Quản lý.

export const HOUR = 60 * 60_000;
export const DAY = 24 * HOUR;

export const newId = (): string => randomUUID();

export const chatWorld = async () => {
  const run = `QA${uid()}`;
  const sport = await createSport({ name: `QA Pickleball ${uid()}` });
  const venue = async (name: string, extra: Parameters<typeof createVenue>[0] = {}) => {
    const v = await createVenue({
      name: `${run} ${name}`,
      openTime: "06:00",
      closeTime: "23:00",
      ...extra,
    });
    await createCourt(v.id, sport.id, { name: "Sân 1" });
    return v;
  };
  const A = await venue("Ánh Dương");
  const C = await venue("Sao Mai");
  const B = await venue("Bình Minh");
  const E = await venue("Cụm trống");
  const X = await venue("Cụm ngừng", { isActive: false });
  const D = await venue("Cụm 24", { openTime: "00:00", closeTime: "24:00" });

  const NVA = await createCustomer({ role: Role.STAFF, name: "Nhân viên A" });
  const NVB = await createCustomer({ role: Role.STAFF, name: "Nhân viên B" });
  const NVC = await createCustomer({ role: Role.STAFF, name: "Nhân viên C" });
  const QL = await createCustomer({ role: Role.ADMIN, name: "Quản lý Chat" });
  const KA = await createCustomer({ name: "Khách A", phone: "0901234567" });
  const KB = await createCustomer({ name: "Khách B", phone: "0907654321" });
  await prisma.staffVenue.createMany({
    data: [
      { userId: NVA.user.id, venueId: A.id },
      { userId: NVA.user.id, venueId: C.id },
      { userId: NVB.user.id, venueId: C.id },
    ],
  });
  return { run, sport, A, B, C, D, E, X, NVA, NVB, NVC, QL, KA, KB };
};
export type ChatWorld = Awaited<ReturnType<typeof chatWorld>>;

// Cuộc dựng thẳng bằng Prisma (mọi trạng thái, mốc thời gian). Mặc định OPEN, tin cuối = now.
export const mkConv = async (data: {
  customerId: number;
  venueId: number;
  status?: ChatStatus;
  lastMessageAt?: Date;
  createdAt?: Date;
  closedAt?: Date;
  closeReason?: ChatCloseReason;
  openedOffDuty?: boolean;
  texts?: { from: "CUSTOMER" | "STAFF"; senderId?: number; body: string }[];
}) => {
  const status = data.status ?? "OPEN";
  const at = data.lastMessageAt ?? new Date();
  const conv = await prisma.chatConversation.create({
    data: {
      customerId: data.customerId,
      venueId: data.venueId,
      status,
      openCustomerId: status === "OPEN" ? data.customerId : null,
      openedOffDuty: data.openedOffDuty ?? false,
      lastMessageAt: at,
      createdAt: data.createdAt ?? at,
      closedAt: status === "CLOSED" ? (data.closedAt ?? at) : null,
      closeReason: status === "CLOSED" ? (data.closeReason ?? "CUSTOMER") : null,
    },
  });
  let lastId: number | null = null;
  let lastCustomer: number | null = null;
  let lastStaff: number | null = null;
  for (const t of data.texts ?? []) {
    const m = await prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        senderId: t.from === "CUSTOMER" ? data.customerId : (t.senderId ?? null),
        senderRole: t.from,
        kind: "TEXT",
        body: t.body,
        createdAt: at,
      },
    });
    lastId = m.id;
    if (t.from === "CUSTOMER") lastCustomer = m.id;
    else lastStaff = m.id;
  }
  return prisma.chatConversation.update({
    where: { id: conv.id },
    data: {
      lastMessageId: lastId,
      lastCustomerMessageId: lastCustomer,
      lastStaffMessageId: lastStaff,
    },
  });
};

type Method = "get" | "post";
export const call = (
  method: Method,
  url: string,
  cookie?: string,
  opts: { body?: unknown; query?: Record<string, unknown> } = {},
) => {
  const req = request(app)[method](url);
  if (cookie) req.set("Cookie", cookie);
  if (opts.query) req.query(opts.query);
  if (opts.body !== undefined) req.send(opts.body as object);
  return req;
};

export const createConv = (
  cookie: string | undefined,
  venueId: number,
  extra: Record<string, unknown> = {},
) =>
  call("post", "/api/chat/conversations", cookie, {
    body: { venueId, text: "Xin chào", clientMsgId: newId(), ...extra },
  });

export const sendAs = (cookie: string | undefined, convId: number, text = "Tin", extra = {}) =>
  call("post", `/api/chat/conversations/${convId}/messages`, cookie, {
    body: { text, clientMsgId: newId(), ...extra },
  });

export const inboxSend = (
  cookie: string | undefined,
  convId: number,
  text = "Trả lời",
  extra = {},
) =>
  call("post", `/api/staff/inbox/conversations/${convId}/messages`, cookie, {
    body: { text, clientMsgId: newId(), ...extra },
  });

export const NOT_FOUND_BODY = {
  error: { code: "CHAT_NOT_FOUND", message: "Không tìm thấy cuộc trò chuyện" },
};

export const dbConv = (id: number) => prisma.chatConversation.findUniqueOrThrow({ where: { id } });
export const dbMessages = (conversationId: number) =>
  prisma.chatMessage.findMany({ where: { conversationId }, orderBy: { id: "asc" } });
