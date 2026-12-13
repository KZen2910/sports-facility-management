import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { runChatMaintenance } from "./chat.maintenance";
import { hub } from "../../lib/realtime/hub";
import {
  type ChatWorld,
  NOT_FOUND_BODY,
  call,
  chatWorld,
  createConv,
  inboxSend,
  newId,
  sendAs,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { type StreamHandle, openStream, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// live-chat TQ-1 / BR-17 / BR-19: viewer demo chỉ thấy cuộc của khách seed (TC-017..021, 023, 175).
// DEMO_READONLY_EMAILS và danh sách seed được thay bằng email ngẫu nhiên của lần chạy (vi.mock).
const { DEMO_NV, DEMO_QL, DEMO_K1, SEED_K2 } = vi.hoisted(() => {
  const r = () => Math.random().toString(36).slice(2, 10);
  return {
    DEMO_NV: `test-demo-nv-${r()}@test.local`,
    DEMO_QL: `test-demo-ql-${r()}@test.local`,
    DEMO_K1: `test-demo-k1-${r()}@test.local`,
    SEED_K2: `test-seed-k2-${r()}@test.local`,
  };
});
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return {
    ...original,
    env: {
      ...original.env,
      DEMO_READONLY_EMAILS: [DEMO_NV, DEMO_QL, DEMO_K1],
      INTERNAL_API_KEY: "test-internal-key-chat",
    },
  };
});
vi.mock("../../lib/seedAccounts", () => ({
  SEED_ACCOUNT_EMAILS: [DEMO_NV, DEMO_QL, DEMO_K1, SEED_K2],
}));

let w: ChatWorld;
let server: Server;
let url: string;
let nv: string;
let ql: string;
let k1: Awaited<ReturnType<typeof createCustomer>>;
let k2: Awaited<ReturnType<typeof createCustomer>>;
let kt: Awaited<ReturnType<typeof createCustomer>>;
let convK2: number;
let convKt: number;
const open: StreamHandle[] = [];

const withEmail = async (id: number, email: string) =>
  prisma.user.update({ where: { id }, data: { email } });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
  nv = await cookieFor(await withEmail(w.NVA.user.id, DEMO_NV));
  ql = await cookieFor(await withEmail(w.QL.user.id, DEMO_QL));
  k1 = await createCustomer({ name: "Khách demo" });
  await withEmail(k1.user.id, DEMO_K1);
  k2 = await createCustomer({ name: "Khách seed", phone: "0911222333" });
  await withEmail(k2.user.id, SEED_K2);
  kt = await createCustomer({ name: "Khách thật", phone: "0988777666" });
  convK2 = (await createConv(k2.cookie, w.A.id, { text: "Tin của khách seed" })).body.data
    .conversation.id;
  convKt = (await createConv(kt.cookie, w.A.id, { text: "Tin của khách thật" })).body.data
    .conversation.id;
  ({ server, url } = await startServer());
});
afterEach(async () => {
  for (const s of open.splice(0)) s.close();
  await vi.waitFor(() => expect(hub.size()).toBe(0));
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const ids = (res: { body: { data: { id: number }[] } }) => res.body.data.map((c) => c.id);

describe("live-chat demo viewer (TQ-1)", () => {
  it("live-chat TC-017, TC-018: NV demo và Quản lý demo chỉ thấy cuộc của khách seed", async () => {
    for (const cookie of [nv, ql]) {
      const res = await call("get", "/api/staff/inbox/conversations", cookie);
      expect(ids(res)).toContain(convK2);
      expect(ids(res)).not.toContain(convKt);
    }
  });

  it("live-chat TC-019: NV demo gọi cuộc của khách thật ở mọi route → 404 chuẩn", async () => {
    const id = convKt;
    const routes = [
      ["get", `/api/staff/inbox/conversations/${id}`],
      ["get", `/api/staff/inbox/conversations/${id}/messages`],
      [
        "post",
        `/api/staff/inbox/conversations/${id}/messages`,
        { text: "x", clientMsgId: newId() },
      ],
      ["post", `/api/staff/inbox/conversations/${id}/read`, { upToId: 1 }],
      ["post", `/api/staff/inbox/conversations/${id}/typing`, {}],
      ["post", `/api/staff/inbox/conversations/${id}/close`, {}],
    ] as const;
    for (const cookie of [nv, ql]) {
      for (const [method, url2, body] of routes) {
        const res = await call(method, url2, cookie, body ? { body } : {});
        expect(res.status, url2).toBe(404);
        expect(res.body).toEqual(NOT_FOUND_BODY);
      }
    }
  });

  it("live-chat TC-021: huy hiệu của NV demo không tính cuộc của khách thật", async () => {
    const before = (await call("get", "/api/staff/inbox/unread", nv)).body.data
      .conversations as number;
    const k = await createCustomer();
    await createConv(k.cookie, w.A.id);
    await sendAs(kt.cookie, convKt, "thêm tin chưa đọc");
    const after = (await call("get", "/api/staff/inbox/unread", nv)).body.data
      .conversations as number;
    expect(after).toBe(before);
    // Quản lý không demo (ở file chat.inbox) vẫn tính; ở đây chỉ kiểm cuộc seed được tính
    await sendAs(k2.cookie, convK2, "tin chưa đọc của khách seed");
    const seedAfter = (await call("get", "/api/staff/inbox/unread", nv)).body.data
      .conversations as number;
    expect(seedAfter).toBeGreaterThanOrEqual(1);
  });

  it("live-chat TC-023, Q1: NV demo gửi tin / kết thúc cuộc seed được; SĐT khách seed hiện đủ, không email", async () => {
    const detail = await call("get", `/api/staff/inbox/conversations/${convK2}`, nv);
    expect(detail.status).toBe(200);
    expect(detail.body.data.customer).toMatchObject({
      name: "Khách seed",
      phone: "0911222333",
      contactMasked: false,
    });
    expect(JSON.stringify(detail.body)).not.toContain("@test.local");
    expect((await inboxSend(nv, convK2, "Nhân viên demo trả lời")).status).toBe(201);
  });

  it("live-chat BR-19: khung chat của Khách demo có demoNotice; khách thường thì không", async () => {
    const demo = await call("get", "/api/chat/start", k1.cookie);
    expect(demo.body.data.demoNotice).toBe(true);
    const normal = await call("get", "/api/chat/start", kt.cookie);
    expect(normal.body.data.demoNotice).toBe(false);
    const conv = await call("get", `/api/chat/conversations/${convKt}`, kt.cookie);
    expect(conv.body.data.demoNotice).toBe(false);
  });

  it("live-chat TC-020, TC-175: SSE và bắt kịp của viewer demo chỉ gồm tin của khách seed", async () => {
    const s1 = await openStream(url, nv);
    const s2 = await openStream(url, ql);
    open.push(s1, s2);
    await s1.waitFor((e) => e.event === "ready");
    await s2.waitFor((e) => e.event === "ready");
    await sendAs(kt.cookie, convKt, "KT nhắn");
    await sendAs(k2.cookie, convK2, "K2 nhắn");
    for (const s of [s1, s2]) {
      await s.waitFor(
        (e) => e.event === "message" && (e.data as { text: string }).text === "K2 nhắn",
        2000,
      );
      expect(
        s.events.some(
          (e) => e.event === "message" && (e.data as { text: string }).text === "KT nhắn",
        ),
      ).toBe(false);
    }
    // bắt kịp: Last-Event-ID = id tin đầu của cuộc seed
    const first = await prisma.chatMessage.findFirstOrThrow({
      where: { conversationId: convK2 },
      orderBy: { id: "asc" },
    });
    const s3 = await openStream(url, nv, { "Last-Event-ID": String(first.id) });
    open.push(s3);
    await s3.waitFor((e) => e.event === "ready");
    const texts = s3.events
      .filter((e) => e.event === "message")
      .map((e) => (e.data as { text: string }).text);
    expect(texts).toContain("K2 nhắn");
    expect(texts).not.toContain("KT nhắn");
    expect(texts).not.toContain("Tin của khách thật");
  });

  it("live-chat bảo mật: viewer demo nối ?lastEventId= không nhận tin khách thật dù mốc nằm trước tin đó", async () => {
    const real = await prisma.chatMessage.findFirstOrThrow({
      where: { conversationId: convKt },
      orderBy: { id: "asc" },
    });
    const seedFirst = await prisma.chatMessage.findFirstOrThrow({
      where: { conversationId: convK2 },
      orderBy: { id: "asc" },
    });
    for (const [cookie, mark] of [
      [nv, real.id - 1],
      [ql, real.id - 1],
      [nv, seedFirst.id],
    ] as const) {
      const s = await openStream(url, cookie, {}, `?lastEventId=${mark}`);
      open.push(s);
      await s.waitFor((e) => e.event === "ready");
      const texts = s.events
        .filter((e) => e.event === "message")
        .map((e) => (e.data as { text: string }).text);
      expect(texts).not.toContain("Tin của khách thật");
      expect(texts).not.toContain("KT nhắn");
    }
  });

  it("live-chat TB-1: tài khoản demo dùng chung – 6 luồng từ 2 IP không đá nhau; cùng IP vẫn bị trần 5", async () => {
    const via = (ip: string) => ({ "x-internal-key": "test-internal-key-chat", "x-client-ip": ip });
    const mine = () => hub.clientsOf(k1.user.id);
    for (let i = 0; i < 3; i++) {
      for (const ip of ["203.0.113.10", "203.0.113.11"]) {
        const s = await openStream(url, k1.cookie, via(ip));
        open.push(s);
        await s.waitFor((e) => e.event === "ready");
      }
    }
    expect(mine()).toHaveLength(6);
    expect(open.some((s) => s.events.some((e) => e.event === "rotate"))).toBe(false);
    // 3 luồng nữa từ IP đầu: nhóm của IP đó đầy 5 nên luồng cũ nhất CỦA IP ĐÓ bị đóng, IP kia không ảnh hưởng
    for (let i = 0; i < 3; i++) {
      const s = await openStream(url, k1.cookie, via("203.0.113.10"));
      open.push(s);
      await s.waitFor((e) => e.event === "ready");
    }
    const rotated = open.filter((s) => s.events.some((e) => e.event === "rotate"));
    expect(rotated).toHaveLength(1);
    expect(mine().filter((c) => c.ipKey === "203.0.113.11")).toHaveLength(3);
    expect(mine().filter((c) => c.ipKey === "203.0.113.10")).toHaveLength(5);
  });

  it("live-chat T-4: job xoá sau 24 giờ cả cuộc của khách seed (không nằm trong DEMO_READONLY_EMAILS)", async () => {
    const old = new Date(Date.now() - 30 * 3_600_000);
    const seedConv = await prisma.chatConversation.create({
      data: {
        customerId: k2.user.id,
        venueId: w.A.id,
        status: "CLOSED",
        closedAt: old,
        closeReason: "STAFF",
        lastMessageAt: old,
      },
    });
    const realConv = await prisma.chatConversation.create({
      data: {
        customerId: kt.user.id,
        venueId: w.A.id,
        status: "CLOSED",
        closedAt: old,
        closeReason: "STAFF",
        lastMessageAt: old,
      },
    });
    const r = await runChatMaintenance(new Date());
    expect(r.demoDeleted).toBeGreaterThanOrEqual(1);
    expect(await prisma.chatConversation.findUnique({ where: { id: seedConv.id } })).toBeNull();
    expect(await prisma.chatConversation.findUnique({ where: { id: realConv.id } })).not.toBeNull();
  });
});
