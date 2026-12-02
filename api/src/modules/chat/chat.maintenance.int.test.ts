import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  DAY,
  HOUR,
  type ChatWorld,
  chatWorld,
  createConv,
  dbConv,
  dbMessages,
  mkConv,
  sendAs,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { runChatMaintenance } from "./chat.maintenance";

// live-chat: job dọn dẹp (TC-084, 124, 133..136, 138..141). Truyền `now` vào runChatMaintenance.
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

const ago = (ms: number) => new Date(Date.now() - ms);
const systemCount = async (id: number) =>
  (await dbMessages(id)).filter((m) => m.kind === "SYSTEM").length;

describe("live-chat job dọn dẹp", () => {
  it("live-chat TC-133, TC-84: cuộc quá 24 giờ bị đóng INACTIVE (kể cả tin cuối do nhân viên), 23h59 còn mở", async () => {
    const k1 = await createCustomer();
    const k2 = await createCustomer();
    const k3 = await createCustomer();
    const stale = await mkConv({
      customerId: k1.user.id,
      venueId: w.A.id,
      lastMessageAt: ago(24 * HOUR + 60_000),
      texts: [{ from: "CUSTOMER", body: "cũ" }],
    });
    const staffLast = await mkConv({
      customerId: k2.user.id,
      venueId: w.A.id,
      lastMessageAt: ago(25 * HOUR),
      texts: [
        { from: "CUSTOMER", body: "hỏi" },
        { from: "STAFF", senderId: w.NVA.user.id, body: "đáp" },
      ],
    });
    const fresh = await mkConv({
      customerId: k3.user.id,
      venueId: w.A.id,
      lastMessageAt: ago(24 * HOUR - 60_000),
    });
    const result = await runChatMaintenance(new Date());
    expect(result.inactiveClosed).toBeGreaterThanOrEqual(2);
    for (const id of [stale.id, staffLast.id]) {
      expect(await dbConv(id)).toMatchObject({
        status: "CLOSED",
        closeReason: "INACTIVE",
        openCustomerId: null,
      });
      expect((await dbMessages(id)).at(-1)).toMatchObject({
        kind: "SYSTEM",
        body: "CLOSED_INACTIVE",
      });
    }
    expect((await dbConv(fresh.id)).status).toBe("OPEN");
  });

  it("live-chat TC-134, TC-135: 250 cuộc quá hạn → mỗi lượt tối đa 200; chạy lặp / song song không tin SYSTEM thừa", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 250; i++) {
      const k = await createCustomer();
      ids.push(
        (
          await prisma.chatConversation.create({
            data: {
              customerId: k.user.id,
              venueId: w.D.id,
              openCustomerId: k.user.id,
              lastMessageAt: ago(30 * HOUR),
            },
          })
        ).id,
      );
    }
    const first = await runChatMaintenance(new Date());
    expect(first.inactiveClosed).toBe(200);
    const [a, b] = await Promise.all([
      runChatMaintenance(new Date()),
      runChatMaintenance(new Date()),
    ]);
    expect(a.inactiveClosed + b.inactiveClosed).toBe(50);
    const closed = await prisma.chatConversation.count({
      where: { id: { in: ids }, status: "CLOSED" },
    });
    expect(closed).toBe(250);
    const system = await prisma.chatMessage.groupBy({
      by: ["conversationId"],
      where: { conversationId: { in: ids } },
      _count: { _all: true },
    });
    expect(system).toHaveLength(250);
    expect(system.every((s) => s._count._all === 1)).toBe(true);
  }, 120_000);

  it("live-chat TC-136: khách gửi tin đúng lúc job đóng → không trạng thái nửa vời", async () => {
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.A.id)).body.data.conversation.id as number;
    await prisma.chatConversation.update({
      where: { id },
      data: { lastMessageAt: ago(24 * HOUR + 1000) },
    });
    const [send] = await Promise.all([
      sendAs(k.cookie, id, "đúng lúc"),
      runChatMaintenance(new Date()),
    ]);
    expect([201, 409]).toContain(send.status);
    const conv = await dbConv(id);
    const texts = (await dbMessages(id)).filter((m) => m.body === "đúng lúc");
    if (send.status === 201) {
      expect(conv.status).toBe("OPEN");
      expect(texts).toHaveLength(1);
    } else {
      expect(conv.status).toBe("CLOSED");
      expect(texts).toHaveLength(0);
    }
    expect(await systemCount(id)).toBe(conv.status === "CLOSED" ? 1 : 0);
  });

  it("live-chat TC-124: đóng bù cuộc mở của khách bị ngừng (tiến trình chết trước closeChatsOfCustomer)", async () => {
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.A.id)).body.data.conversation.id as number;
    await prisma.user.update({ where: { id: k.user.id }, data: { isActive: false } });
    const r = await runChatMaintenance(new Date());
    expect(r.deactivatedClosed).toBeGreaterThanOrEqual(1);
    expect(await dbConv(id)).toMatchObject({
      status: "CLOSED",
      closeReason: "CUSTOMER_DEACTIVATED",
    });
    expect((await dbMessages(id)).at(-1)?.body).toBe("CUSTOMER_DEACTIVATED");
  });

  it("live-chat TC-138, TC-139: xoá cuộc đã kết thúc quá 90 ngày kèm tin (cascade), theo lô 500", async () => {
    const k = await createCustomer();
    const old = await mkConv({
      customerId: k.user.id,
      venueId: w.A.id,
      status: "CLOSED",
      closedAt: ago(91 * DAY),
      texts: [{ from: "CUSTOMER", body: "rất cũ" }],
    });
    const recent = await mkConv({
      customerId: k.user.id,
      venueId: w.A.id,
      status: "CLOSED",
      closedAt: ago(89 * DAY),
    });
    const openOld = await mkConv({
      customerId: k.user.id,
      venueId: w.A.id,
      lastMessageAt: ago(100 * DAY),
    });
    const bulk = await createCustomer();
    await prisma.chatConversation.createMany({
      data: Array.from({ length: 1200 }, () => ({
        customerId: bulk.user.id,
        venueId: w.D.id,
        status: "CLOSED" as const,
        lastMessageAt: ago(120 * DAY),
        closedAt: ago(100 * DAY),
        closeReason: "CUSTOMER" as const,
      })),
    });
    const r = await runChatMaintenance(new Date());
    expect(r.deleted).toBeGreaterThanOrEqual(1201);
    expect(await prisma.chatConversation.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.chatMessage.count({ where: { conversationId: old.id } })).toBe(0);
    expect(await prisma.chatConversation.findUnique({ where: { id: recent.id } })).not.toBeNull();
    // cuộc OPEN cũ chỉ bị đóng, không bị xoá trong cùng lượt
    expect((await dbConv(openOld.id)).status).toBe("CLOSED");
    expect(await prisma.chatConversation.count({ where: { customerId: bulk.user.id } })).toBe(0);
  }, 60_000);

  it("live-chat TC-140, TC-141: xoá cuộc đã đóng quá 24 giờ của tài khoản demo; không đặt DEMO thì giữ", async () => {
    const demo = await createCustomer();
    const real = await createCustomer();
    const mk = (customerId: number, h: number) =>
      mkConv({ customerId, venueId: w.A.id, status: "CLOSED", closedAt: ago(h * HOUR) });
    const d25 = await mk(demo.user.id, 25);
    const d23 = await mk(demo.user.id, 23);
    const r25 = await mk(real.user.id, 25);
    const email = (await prisma.user.findUniqueOrThrow({ where: { id: demo.user.id } })).email;

    // Không đặt DEMO: bước demo không chạy
    const off = await runChatMaintenance(new Date(), { demoEmails: [] });
    expect(off.demoDeleted).toBe(0);
    expect(await prisma.chatConversation.findUnique({ where: { id: d25.id } })).not.toBeNull();

    const on = await runChatMaintenance(new Date(), { demoEmails: [email] });
    expect(on.demoDeleted).toBe(1);
    expect(await prisma.chatConversation.findUnique({ where: { id: d25.id } })).toBeNull();
    expect(await prisma.chatConversation.findUnique({ where: { id: d23.id } })).not.toBeNull();
    expect(await prisma.chatConversation.findUnique({ where: { id: r25.id } })).not.toBeNull();
  });
});
