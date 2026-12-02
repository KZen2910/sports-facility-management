import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  DAY,
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  dbConv,
  inboxSend,
  mkConv,
  sendAs,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { resetTypingThrottle } from "./chat.send.service";

// live-chat: đã đọc, chưa đọc, typing, phân trang tin, lịch sử (TC-092..114, 129..131)
let w: ChatWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
});
afterEach(() => {
  vi.useRealTimers();
  resetTypingThrottle();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const open = async (venueId = w.C.id) => {
  const k = await createCustomer({ name: "Khách đọc" });
  const id = (await createConv(k.cookie, venueId)).body.data.conversation.id as number;
  return { k, id };
};
const readUrl = (id: number) => `/api/chat/conversations/${id}/read`;

describe("live-chat đọc và chưa đọc", () => {
  it("live-chat TC-092, TC-093, TC-094: unread của khách đếm tin nhân viên (không tóm tắt, không tin mình)", async () => {
    const { k, id } = await open();
    expect((await call("get", "/api/chat/unread", w.KB.cookie)).body.data).toEqual({
      conversationId: null,
      count: 0,
    });
    for (let i = 0; i < 3; i++) await inboxSend(w.NVA.cookie, id, `NV ${i}`);
    const unread = await call("get", "/api/chat/unread", k.cookie);
    expect(unread.body.data).toEqual({ conversationId: id, count: 3 });
    const last = (await dbConv(id)).lastMessageId as number;
    const read = await call("post", readUrl(id), k.cookie, { body: { upToId: last } });
    expect(read.status).toBe(204);
    expect((await call("get", "/api/chat/unread", k.cookie)).body.data.count).toBe(0);
    expect((await dbConv(id)).customerLastReadId).toBe(last);
  });

  it("live-chat TC-095, TC-096, TC-097: mốc không giảm, bị chặn bởi last_message_id, upToId sai → 400", async () => {
    const { k, id } = await open();
    await inboxSend(w.NVA.cookie, id, "a");
    const last = (await dbConv(id)).lastMessageId as number;
    await call("post", readUrl(id), k.cookie, { body: { upToId: last } });
    expect((await call("post", readUrl(id), k.cookie, { body: { upToId: 1 } })).status).toBe(204);
    expect((await dbConv(id)).customerLastReadId).toBe(last);
    await call("post", readUrl(id), k.cookie, { body: { upToId: 9_999_999 } });
    expect((await dbConv(id)).customerLastReadId).toBe(last);
    for (const upToId of [0, -1, "x", undefined]) {
      expect((await call("post", readUrl(id), k.cookie, { body: { upToId } })).status).toBe(400);
    }
  });

  it("live-chat TC-098: read vào cuộc của người khác → 404, mốc không đổi", async () => {
    const { id } = await open();
    const before = await dbConv(id);
    const res = await call("post", readUrl(id), w.KB.cookie, { body: { upToId: 5 } });
    expect(res.status).toBe(404);
    expect(await dbConv(id)).toMatchObject({
      customerLastReadId: before.customerLastReadId,
      staffLastReadId: before.staffLastReadId,
    });
  });

  it("live-chat TC-099, TC-100, TC-102: mốc đọc theo bên; người gửi tự đọc tới tin của mình", async () => {
    const { k, id } = await open();
    const first = await call("get", `/api/chat/conversations/${id}/messages`, k.cookie);
    const t1 = (first.body.data as { id: number }[]).at(-1)?.id as number;
    const nva = await call("post", `/api/staff/inbox/conversations/${id}/read`, w.NVA.cookie, {
      body: { upToId: t1 },
    });
    expect(nva.status).toBe(204);
    const t2 = (await sendAs(k.cookie, id, "tin 2")).body.data.id as number;
    const conv = await dbConv(id);
    expect(conv.staffLastReadId).toBe(t1);
    expect(conv.staffLastReadId).toBeLessThan(t2);
    expect(conv.customerLastReadId).toBe(t2);
    // NV-B (cùng cụm) thấy cùng mốc
    const detail = await call("get", `/api/staff/inbox/conversations/${id}`, w.NVB.cookie);
    expect(detail.body.data.staffLastReadId).toBe(t1);
    expect((await call("get", "/api/chat/unread", k.cookie)).body.data.count).toBe(0);
  });

  it("live-chat TC-103, TC-104, TC-105: huy hiệu Hộp thư đếm CUỘC mở có tin khách chưa đọc, theo phạm vi", async () => {
    const mk = async (venueId: number, extra: number) => {
      const o = await open(venueId);
      for (let i = 0; i < extra; i++) await sendAs(o.k.cookie, o.id, `thêm ${i}`);
      return o;
    };
    const base = (await call("get", "/api/staff/inbox/unread", w.NVA.cookie)).body.data
      .conversations as number;
    const c1 = await mk(w.A.id, 4);
    await mk(w.C.id, 0);
    await mk(w.A.id, 1);
    const bm = await mk(w.B.id, 1);
    // chỉ tin của nhân viên → không tính: cuộc mới mà NV đã trả lời (staff_last_read = tin NV)
    const replied = await mk(w.A.id, 0);
    await inboxSend(w.NVA.cookie, replied.id, "đã trả lời");
    // cuộc đã đóng còn tin chưa đọc → không tính
    const closed = await mk(w.A.id, 1);
    await call("post", `/api/chat/conversations/${closed.id}/close`, closed.k.cookie);

    const nva = await call("get", "/api/staff/inbox/unread", w.NVA.cookie);
    expect(nva.body.data.conversations).toBe(base + 3);
    const lastOf1 = (await dbConv(c1.id)).lastMessageId as number;
    await call("post", `/api/staff/inbox/conversations/${c1.id}/read`, w.NVA.cookie, {
      body: { upToId: lastOf1 },
    });
    expect(
      (await call("get", "/api/staff/inbox/unread", w.NVA.cookie)).body.data.conversations,
    ).toBe(base + 2);
    // Quản lý tính cả Bình Minh, NV-A thì không
    const ql = await call("get", "/api/staff/inbox/unread", w.QL.cookie);
    // nva đã đọc cuộc c1 nên ít hơn lúc trước 1; Quản lý còn tính cả Bình Minh
    expect(ql.body.data.conversations).toBeGreaterThanOrEqual(base + 2 + 1);
    expect(bm.id).toBeGreaterThan(0);
  });

  it("live-chat TC-107, TC-110, TC-111, TC-112: typing không ghi DB, throttle 2 giây, cuộc đóng / sai quyền", async () => {
    const { k, id } = await open();
    const before = await dbConv(id);
    const url = `/api/chat/conversations/${id}/typing`;
    expect((await call("post", url, k.cookie)).status).toBe(204);
    expect((await call("post", url, k.cookie)).status).toBe(204);
    const after = await dbConv(id);
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(await prisma.chatMessage.count({ where: { conversationId: id } })).toBe(1);
    expect((await call("post", url, k.cookie, { body: { typing: true } })).status).toBe(400);
    expect((await call("post", url, w.KB.cookie)).status).toBe(404);
    expect(
      (await call("post", `/api/staff/inbox/conversations/${id}/typing`, w.NVA.cookie)).status,
    ).toBe(204);
    const closed = await mkConv({ customerId: k.user.id, venueId: w.C.id, status: "CLOSED" });
    expect(
      (await call("post", `/api/chat/conversations/${closed.id}/typing`, k.cookie)).status,
    ).toBe(409);
  });

  it("live-chat TC-113, TC-114: phân trang tin 30 / lần, limit 1..50, before", async () => {
    const { k, id } = await open();
    for (let i = 0; i < 60; i++) await sendAs(k.cookie, id, `m${i}`);
    // 61 tin (1 tin đầu + 60)
    const url = `/api/chat/conversations/${id}/messages`;
    const p1 = await call("get", url, k.cookie);
    expect(p1.body.data).toHaveLength(30);
    expect(p1.body.meta.hasMore).toBe(true);
    const ids1 = (p1.body.data as { id: number }[]).map((m) => m.id);
    expect([...ids1].sort((a, b) => a - b)).toEqual(ids1);
    const p2 = await call("get", url, k.cookie, { query: { before: p1.body.meta.nextBefore } });
    expect(p2.body.data).toHaveLength(30);
    const p3 = await call("get", url, k.cookie, { query: { before: p2.body.meta.nextBefore } });
    expect(p3.body.data).toHaveLength(1);
    expect(p3.body.meta.hasMore).toBe(false);
    const all = [...p3.body.data, ...p2.body.data, ...p1.body.data] as { id: number }[];
    expect(new Set(all.map((m) => m.id)).size).toBe(61);
    expect((await call("get", url, k.cookie, { query: { limit: 50 } })).body.data).toHaveLength(50);
    expect((await call("get", url, k.cookie, { query: { limit: 1 } })).body.data).toHaveLength(1);
    for (const query of [{ limit: 51 }, { limit: 0 }, { limit: "abc" }, { before: -1 }]) {
      expect((await call("get", url, k.cookie, { query })).status, JSON.stringify(query)).toBe(400);
    }
    // đúng 30 tin → không còn trang sau
    const k30 = await createCustomer();
    const id30 = (await createConv(k30.cookie, w.C.id)).body.data.conversation.id as number;
    for (let i = 0; i < 29; i++) await sendAs(k30.cookie, id30, `n${i}`);
    const exact = await call("get", `/api/chat/conversations/${id30}/messages`, k30.cookie);
    expect(exact.body.data).toHaveLength(30);
    expect(exact.body.meta.hasMore).toBe(false);
  });

  it("live-chat TC-129, TC-130: lịch sử 30 ngày, mới nhất trước, phân trang con trỏ 20 / lần", async () => {
    const k = await createCustomer();
    const mk = (days: number) =>
      mkConv({
        customerId: k.user.id,
        venueId: w.A.id,
        status: "CLOSED",
        closedAt: new Date(Date.now() - days * DAY),
        texts: [{ from: "CUSTOMER", body: `cuộc ${days} ngày` }],
      });
    await mk(31);
    const c29 = await mk(29);
    const c5 = await mk(5);
    const openConv = await mkConv({ customerId: k.user.id, venueId: w.A.id });
    const res = await call("get", "/api/chat/conversations", k.cookie);
    const items = res.body.data as {
      id: number;
      lastMessage: { text: string } | null;
      venue: { name: string };
    }[];
    expect(items.map((c) => c.id)).toEqual([c5.id, c29.id]);
    expect(items.map((c) => c.id)).not.toContain(openConv.id);
    expect(items[0]?.lastMessage?.text).toBe("cuộc 5 ngày");
    expect(items[0]?.venue.name).toContain("Ánh Dương");

    const many = await createCustomer();
    for (let i = 0; i < 45; i++) {
      await mkConv({ customerId: many.user.id, venueId: w.A.id, status: "CLOSED" });
    }
    const sizes: number[] = [];
    const seen = new Set<number>();
    let cursor: number | undefined;
    for (let i = 0; i < 3; i++) {
      const page = await call("get", "/api/chat/conversations", many.cookie, {
        query: cursor ? { cursor } : {},
      });
      sizes.push(page.body.data.length);
      for (const c of page.body.data as { id: number }[]) seen.add(c.id);
      cursor = page.body.meta.nextCursor ?? undefined;
    }
    expect(sizes).toEqual([20, 20, 5]);
    expect(seen.size).toBe(45);
    for (const c of [-1, "abc"]) {
      expect(
        (await call("get", "/api/chat/conversations", many.cookie, { query: { cursor: c } }))
          .status,
      ).toBe(400);
    }
  });

  it("live-chat TC-131: khách đọc được cuộc đã kết thúc, gửi vào đó → 409", async () => {
    const k = await createCustomer();
    const conv = await mkConv({
      customerId: k.user.id,
      venueId: w.A.id,
      status: "CLOSED",
      texts: [{ from: "CUSTOMER", body: "cũ" }],
    });
    expect((await call("get", `/api/chat/conversations/${conv.id}`, k.cookie)).status).toBe(200);
    const msgs = await call("get", `/api/chat/conversations/${conv.id}/messages`, k.cookie);
    expect(msgs.body.data).toHaveLength(1);
    expect((await sendAs(k.cookie, conv.id)).status).toBe(409);
  });
});
