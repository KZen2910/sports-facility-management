import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { type ChatWorld, call, chatWorld, createConv, dbMessages } from "../test/chatFixtures";
import { createCustomer } from "../test/bookingFixtures";
import { ensureTestDatabase } from "../test/db";
import { cleanupVenueData } from "../test/venueFixtures";
import { seedChat } from "./seedChat";

// live-chat TC-142, TC-143, TC-144: seed chat (idempotent, không đụng cuộc của khách thật)
let w: ChatWorld;
let k1: Awaited<ReturnType<typeof createCustomer>>;
let k2: Awaited<ReturnType<typeof createCustomer>>;
let kt: Awaited<ReturnType<typeof createCustomer>>;
let refs: Parameters<typeof seedChat>[1];

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
  k1 = await createCustomer({ name: "Khách demo 1" });
  k2 = await createCustomer({ name: "Khách demo 2" });
  kt = await createCustomer({ name: "Khách thật" });
  refs = {
    seedUserIds: [k1.user.id, k2.user.id, w.NVA.user.id],
    khach2Id: k2.user.id,
    customerId: k1.user.id,
    staffId: w.NVA.user.id,
    venueId: w.A.id,
  };
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("seed chat", () => {
  it("live-chat TC-142: xoá cuộc cũ của tài khoản seed, giữ cuộc của khách thật, chạy 2 lần không lỗi", async () => {
    // cuộc cũ của K1 (đang mở) và K2 sẽ bị xoá; cuộc của khách thật còn nguyên
    await createConv(k1.cookie, w.C.id, { text: "cuộc cũ K1" });
    const real = (await createConv(kt.cookie, w.A.id, { text: "cuộc khách thật" })).body.data
      .conversation.id as number;
    await seedChat(prisma, refs);
    await seedChat(prisma, refs);
    expect(await prisma.chatConversation.count({ where: { customerId: k1.user.id } })).toBe(1);
    expect(await prisma.chatConversation.count({ where: { customerId: k2.user.id } })).toBe(1);
    expect(await prisma.chatConversation.findUnique({ where: { id: real } })).not.toBeNull();
    expect((await dbMessages(real)).map((m) => m.body)).toContain("cuộc khách thật");
    expect(await prisma.chatMessage.count({ where: { body: "cuộc cũ K1" } })).toBe(0);
  });

  it("live-chat TC-143: 1 cuộc mở của khach2 (tóm tắt, 2 tin khách, 1 trả lời staff) và 1 cuộc đã kết thúc của customer, customer không có cuộc mở", async () => {
    const open = await prisma.chatConversation.findFirstOrThrow({
      where: { customerId: k2.user.id },
    });
    expect(open).toMatchObject({ status: "OPEN", venueId: w.A.id, openCustomerId: k2.user.id });
    const msgs = await dbMessages(open.id);
    expect(msgs.map((m) => `${m.kind}:${m.senderRole}`)).toEqual([
      "SUMMARY:CUSTOMER",
      "TEXT:CUSTOMER",
      "TEXT:STAFF",
      "TEXT:CUSTOMER",
    ]);
    expect(msgs[2]?.senderId).toBe(w.NVA.user.id);
    const closed = await prisma.chatConversation.findFirstOrThrow({
      where: { customerId: k1.user.id },
    });
    expect(closed).toMatchObject({ status: "CLOSED", openCustomerId: null, closeReason: "STAFF" });
    expect((await dbMessages(closed.id)).at(-1)).toMatchObject({
      kind: "SYSTEM",
      body: "CLOSED_BY_STAFF",
    });
    expect(
      await prisma.chatConversation.count({ where: { customerId: k1.user.id, status: "OPEN" } }),
    ).toBe(0);
  });

  it("live-chat TC-144: nhân viên mở Hộp thư sau seed thấy cuộc mở của khách seed, huy hiệu 1", async () => {
    const list = await call("get", "/api/staff/inbox/conversations", w.NVA.cookie);
    const seeded = (list.body.data as { customer: { id: number }; unread: number }[]).find(
      (c) => c.customer.id === k2.user.id,
    );
    expect(seeded?.unread).toBe(1);
    const unread = await call("get", "/api/staff/inbox/unread", w.NVA.cookie);
    expect(unread.body.data.conversations).toBeGreaterThanOrEqual(1);
    // khách seed vào widget thấy cuộc đang mở, K1 chưa có cuộc mở (thấy bước chọn cụm)
    expect((await call("get", "/api/chat/start", k2.cookie)).body.data.current).not.toBeNull();
    expect((await call("get", "/api/chat/start", k1.cookie)).body.data.current).toBeNull();
  });
});
