import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { type ChatWorld, chatWorld, newId } from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import {
  CHAT_CUSTOMER_SEND_PER_MIN,
  CHAT_IP_PER_15_MIN,
  CHAT_STAFF_SEND_PER_MIN,
  CHAT_STREAM_PER_MIN,
  CHAT_TYPING_PER_MIN,
} from "./chat.config";
import {
  createChatIpLimiter,
  createChatSendLimiter,
  createChatStreamLimiter,
  createChatTypingLimiter,
  withSessionIpLimit,
} from "./chat.rateLimit";
import { createChatRouters } from "./chat.routes";

// live-chat: rate limit (TC-072..079). Router dựng với limiter có hạn mức đúng / nhỏ.
let w: ChatWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const miniApp = (limiters: Parameters<typeof createChatRouters>[0] = {}) => {
  const { chatRouter, inboxRouter } = createChatRouters(limiters);
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use("/api/chat", chatRouter);
  a.use("/api/staff/inbox", inboxRouter);
  a.use(errorHandler);
  return a;
};
const post = (a: express.Express, url: string, cookie: string, body?: object) =>
  request(a).post(url).set("Cookie", cookie).send(body);

describe("live-chat rate limit", () => {
  it("hạn mức mặc định đúng quy định (Q7)", () => {
    expect([
      CHAT_CUSTOMER_SEND_PER_MIN,
      CHAT_STAFF_SEND_PER_MIN,
      CHAT_TYPING_PER_MIN,
      CHAT_STREAM_PER_MIN,
    ]).toEqual([10, 30, 30, 20]);
    expect(CHAT_IP_PER_15_MIN).toBe(3000);
  });

  it("live-chat TC-072, TC-074: khách gửi tin thứ 11 trong 1 phút → 429; khách khác cùng IP không bị ảnh hưởng", async () => {
    const a = miniApp({ sendLimiter: createChatSendLimiter(10, 30) });
    const ka = await createCustomer();
    const kb = await createCustomer();
    const id = (
      await post(a, "/api/chat/conversations", ka.cookie, {
        venueId: w.A.id,
        text: "đầu",
        clientMsgId: newId(),
      })
    ).body.data.conversation.id as number;
    const url = `/api/chat/conversations/${id}/messages`;
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) {
      statuses.push(
        (await post(a, url, ka.cookie, { text: `t${i}`, clientMsgId: newId() })).status,
      );
    }
    // 1 tin đầu tạo cuộc + 9 tin đầu = 10 lượt; tin thứ 10 và sau đó bị chặn (BR-09: chung bộ đếm)
    expect(statuses.slice(0, 9)).toEqual(Array(9).fill(201));
    expect(statuses[9]).toBe(429);
    const limited = await post(a, url, ka.cookie, { text: "nữa", clientMsgId: newId() });
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(limited.body.error.message).toBe("Bạn gửi nhanh quá, vui lòng đợi một chút");
    expect(await prisma.chatMessage.count({ where: { conversationId: id } })).toBe(10);
    const other = await post(a, "/api/chat/conversations", kb.cookie, {
      venueId: w.A.id,
      text: "x",
      clientMsgId: newId(),
    });
    expect(other.status).toBe(201);
  });

  it("live-chat TC-073: nhân viên 30 / phút (tin 31 → 429), khách vẫn gửi bình thường", async () => {
    const a = miniApp({ sendLimiter: createChatSendLimiter(10, 30) });
    const k = await createCustomer();
    const id = (
      await post(a, "/api/chat/conversations", k.cookie, {
        venueId: w.A.id,
        text: "đầu",
        clientMsgId: newId(),
      })
    ).body.data.conversation.id as number;
    const url = `/api/staff/inbox/conversations/${id}/messages`;
    const results: number[] = [];
    for (let i = 0; i < 31; i++) {
      results.push(
        (await post(a, url, w.NVA.cookie, { text: `n${i}`, clientMsgId: newId() })).status,
      );
    }
    expect(results.slice(0, 30)).toEqual(Array(30).fill(201));
    expect(results[30]).toBe(429);
    expect(
      (
        await post(a, `/api/chat/conversations/${id}/messages`, k.cookie, {
          text: "khách",
          clientMsgId: newId(),
        })
      ).status,
    ).toBe(201);
  });

  it("live-chat TC-075: tin đầu tạo cuộc tính chung bộ đếm với POST messages", async () => {
    const a = miniApp({ sendLimiter: createChatSendLimiter(3, 30) });
    const k = await createCustomer();
    const created = await post(a, "/api/chat/conversations", k.cookie, {
      venueId: w.A.id,
      text: "1",
      clientMsgId: newId(),
    });
    const id = created.body.data.conversation.id as number;
    const url = `/api/chat/conversations/${id}/messages`;
    expect((await post(a, url, k.cookie, { text: "2", clientMsgId: newId() })).status).toBe(201);
    expect((await post(a, url, k.cookie, { text: "3", clientMsgId: newId() })).status).toBe(201);
    expect((await post(a, url, k.cookie, { text: "4", clientMsgId: newId() })).status).toBe(429);
  });

  it("live-chat TC-076: hết cửa sổ thì gửi lại được", async () => {
    const limiter = createRateLimiter({ windowMs: 300, limit: 1, message: "x" });
    const a = express();
    a.post("/x", limiter, (_req, res) => res.sendStatus(204));
    expect((await request(a).post("/x")).status).toBe(204);
    expect((await request(a).post("/x")).status).toBe(429);
    await new Promise((r) => setTimeout(r, 400));
    expect((await request(a).post("/x")).status).toBe(204);
  });

  it("live-chat TC-077: typing request 31 trong 1 phút → 429, không ghi DB", async () => {
    const a = miniApp({ typingLimiter: createChatTypingLimiter(30) });
    const k = await createCustomer();
    const id = (
      await post(a, "/api/chat/conversations", k.cookie, {
        venueId: w.A.id,
        text: "đầu",
        clientMsgId: newId(),
      })
    ).body.data.conversation.id as number;
    const before = await prisma.chatConversation.findUniqueOrThrow({ where: { id } });
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++)
      statuses.push((await post(a, `/api/chat/conversations/${id}/typing`, k.cookie)).status);
    expect(statuses.slice(0, 30).every((s) => s === 204)).toBe(true);
    expect(statuses[30]).toBe(429);
    const after = await prisma.chatConversation.findUniqueOrThrow({ where: { id } });
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });

  it("live-chat TC-078: stream limiter theo tài khoản, vượt hạn mức → 429 trước khi mở luồng", async () => {
    const a = express();
    a.use(cookieParser());
    a.get("/s", createChatStreamLimiter(20), (_req, res) => res.sendStatus(204));
    const k = await createCustomer();
    for (let i = 0; i < 20; i++)
      expect((await request(a).get("/s").set("Cookie", k.cookie)).status).toBe(204);
    const res = await request(a).get("/s").set("Cookie", k.cookie);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("live-chat TC-079: trần IP riêng cho request chat / Hộp thư có phiên; không phiên theo mức chung", async () => {
    const global = createRateLimiter({ windowMs: 60_000, limit: 3, message: "x" });
    const staffIp = createRateLimiter({ windowMs: 60_000, limit: 6, message: "x" });
    const chatIp = createChatIpLimiter(10);
    const a = express();
    a.use(cookieParser());
    a.use("/api", withSessionIpLimit(global, staffIp, chatIp));
    a.use((_req, res) => res.sendStatus(200));
    const k = await createCustomer();
    // 10 request chat có phiên đều qua (vượt mức chung 3), request thứ 11 bị chặn
    const chat: number[] = [];
    for (let i = 0; i < 11; i++)
      chat.push((await request(a).get("/api/chat/unread").set("Cookie", k.cookie)).status);
    expect(chat.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(chat[10]).toBe(429);
    // Hộp thư có phiên cùng trần chat; /api/staff khác dùng trần nhân viên; không phiên dùng mức chung
    const staff: number[] = [];
    for (let i = 0; i < 7; i++)
      staff.push((await request(a).get("/api/staff/venues").set("Cookie", w.NVA.cookie)).status);
    expect(staff.slice(0, 6).every((s) => s === 200)).toBe(true);
    expect(staff[6]).toBe(429);
    const anon: number[] = [];
    for (let i = 0; i < 4; i++) anon.push((await request(a).get("/api/health")).status);
    expect(anon).toEqual([200, 200, 200, 429]);
    const inboxLimited = await request(a)
      .get("/api/staff/inbox/unread")
      .set("Cookie", w.NVA.cookie);
    expect(inboxLimited.status).toBe(429); // chung trần chat đã dùng hết bởi cùng IP
  });
});
