import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import {
  DAY,
  HOUR,
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  dbConv,
  dbMessages,
  mkConv,
  newId,
} from "../../../test/chatFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createCustomer } from "../../../test/bookingFixtures";

// live-chat: tạo cuộc, gợi ý cụm, hạn mức (TC-027..TC-051, TC-034, TC-184)
let w: ChatWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const fresh = () => createCustomer({ name: "Khách mới" });

describe("live-chat create", () => {
  it("live-chat TC-027: tạo cuộc có tóm tắt → SUMMARY rồi TEXT, onDuty / openedOffDuty", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T03:00:00.000Z")); // 10:00 giờ VN
    const k = await fresh();
    const res = await createConv(k.cookie, w.A.id, {
      summary: ["Giá sân?", "Giờ mở cửa?", "Đặt cọc?"],
    });
    expect(res.status).toBe(201);
    const conv = await dbConv(res.body.data.conversation.id);
    expect(conv.status).toBe("OPEN");
    expect(conv.openCustomerId).toBe(k.user.id);
    const msgs = await dbMessages(conv.id);
    expect(msgs.map((m) => m.kind)).toEqual(["SUMMARY", "TEXT"]);
    expect(msgs[0]?.body).toBe("Giá sân?\nGiờ mở cửa?\nĐặt cọc?");
    expect(res.body.data.conversation).toMatchObject({
      onDuty: true,
      openedOffDuty: false,
      unread: 0,
    });
    expect(res.body.data.messages).toHaveLength(2);
    expect(conv.lastMessageId).toBe(msgs[1]?.id);
    expect(conv.lastCustomerMessageId).toBe(msgs[1]?.id);
  });

  it("live-chat TC-028: không summary / summary rỗng → chỉ 1 tin TEXT", async () => {
    for (const extra of [{}, { summary: [] }]) {
      const k = await fresh();
      const res = await createConv(k.cookie, w.A.id, extra);
      expect(res.status).toBe(201);
      expect((await dbMessages(res.body.data.conversation.id)).map((m) => m.kind)).toEqual([
        "TEXT",
      ]);
    }
  });

  it("live-chat TC-029, TC-184: tóm tắt 5×200 (body ≤ 1024) ok; 6 câu / 201 ký tự / rỗng → 400", async () => {
    const k = await fresh();
    const ok = await createConv(k.cookie, w.A.id, {
      summary: Array.from({ length: 5 }, () => "a".repeat(200)),
    });
    expect(ok.status).toBe(201);
    const k2 = await fresh();
    for (const summary of [
      Array.from({ length: 6 }, () => "a"),
      ["a".repeat(201)],
      [""],
      ["   "],
    ]) {
      const bad = await createConv(k2.cookie, w.A.id, { summary });
      expect(bad.status, JSON.stringify(summary).slice(0, 30)).toBe(400);
    }
    const html = await createConv(k2.cookie, w.A.id, { summary: ["<img onerror=alert(1)>"] });
    expect(html.status).toBe(201);
    const stored = await dbMessages(html.body.data.conversation.id);
    expect(stored[0]?.body).toBe("<img onerror=alert(1)>");
  });

  it("live-chat TC-030: 23:15 giờ VN ngoài giờ trực → vẫn tạo, openedOffDuty", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T16:15:00.000Z")); // 23:15 VN
    const k = await fresh();
    const res = await createConv(k.cookie, w.A.id);
    expect(res.status).toBe(201);
    expect(res.body.data.conversation).toMatchObject({ onDuty: false, openedOffDuty: true });
    expect((await dbConv(res.body.data.conversation.id)).openedOffDuty).toBe(true);
  });

  it("live-chat TC-034, TC-026: đồng hồ / customerId giả từ máy khách bị bỏ qua hoặc 400", async () => {
    const k = await fresh();
    const bad = await createConv(k.cookie, w.A.id, { clientNow: "2026-01-01T00:00:00Z" });
    expect(bad.status).toBe(400);
    const bad2 = await createConv(k.cookie, w.A.id, { customerId: w.KB.user.id });
    expect(bad2.status).toBe(400);
    expect(await prisma.chatConversation.count({ where: { customerId: k.user.id } })).toBe(0);
    const header = await call("post", "/api/chat/conversations", k.cookie, {
      body: { venueId: w.A.id, text: "x", clientMsgId: newId() },
    }).set("x-client-time", "2000-01-01T00:00:00Z");
    expect(header.status).toBe(201);
  });

  it("live-chat TC-035: GET start trả current = cuộc đang mở", async () => {
    const k = await fresh();
    const created = await createConv(k.cookie, w.A.id);
    const res = await call("get", "/api/chat/start", k.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.current.id).toBe(created.body.data.conversation.id);
  });

  it("live-chat TC-036, TC-037: song song 2 / 10 lần tạo → đúng 1 × 201, còn lại 409 CHAT_ALREADY_OPEN", async () => {
    for (const n of [2, 10]) {
      const k = await fresh();
      const results = await Promise.all(
        Array.from({ length: n }, (_, i) => createConv(k.cookie, w.A.id, { text: `Tin ${i}` })),
      );
      const ok = results.filter((r) => r.status === 201);
      const conflicts = results.filter((r) => r.status === 409);
      expect(ok).toHaveLength(1);
      expect(conflicts).toHaveLength(n - 1);
      const id = ok[0]?.body.data.conversation.id as number;
      for (const c of conflicts) {
        expect(c.body.error.code).toBe("CHAT_ALREADY_OPEN");
        expect(c.body.error.details.conversationId).toBe(id);
      }
      expect(
        await prisma.chatConversation.count({ where: { customerId: k.user.id, status: "OPEN" } }),
      ).toBe(1);
      // Tin của request thua không tồn tại (rollback)
      expect(
        await prisma.chatMessage.count({ where: { conversation: { customerId: k.user.id } } }),
      ).toBe(1);
    }
  });

  it("live-chat TC-038: cuộc mở ở cụm khác → 409; đóng cuộc cũ rồi tạo được", async () => {
    const k = await fresh();
    const first = await createConv(k.cookie, w.A.id);
    expect((await createConv(k.cookie, w.C.id)).status).toBe(409);
    const closed = await call(
      "post",
      `/api/chat/conversations/${first.body.data.conversation.id}/close`,
      k.cookie,
    );
    expect(closed.status).toBe(200);
    expect((await createConv(k.cookie, w.C.id)).status).toBe(201);
  });

  it("live-chat TC-039, TC-040: cụm ngừng / không tồn tại → 422; venueId sai → 400", async () => {
    const k = await fresh();
    for (const venueId of [w.X.id, 999_999]) {
      const res = await createConv(k.cookie, venueId);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("CHAT_VENUE_UNAVAILABLE");
    }
    expect(await prisma.chatConversation.count({ where: { customerId: k.user.id } })).toBe(0);
    for (const venueId of [0, -1, "abc", 1.5, undefined]) {
      expect((await createConv(k.cookie, venueId as number)).status).toBe(400);
    }
  });

  it("live-chat TC-041, TC-042, TC-043, TC-044: hạn mức 5 cuộc / 24 giờ", async () => {
    const k = await fresh();
    for (let i = 0; i < 5; i++) {
      const res = await createConv(k.cookie, w.A.id);
      expect(res.status).toBe(201);
      await call(
        "post",
        `/api/chat/conversations/${res.body.data.conversation.id}/close`,
        k.cookie,
      );
    }
    const sixth = await createConv(k.cookie, w.A.id);
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.code).toBe("CHAT_DAILY_LIMIT");
    expect(await prisma.chatConversation.count({ where: { customerId: k.user.id } })).toBe(5);

    // TC-043: khách khác không bị tính
    expect((await createConv(w.KB.cookie, w.A.id)).status).toBe(201);

    // TC-042: cuộc cũ nhất cách 24h + 1s không tính; cách 23h59 thì tính
    const oldest = await prisma.chatConversation.findFirstOrThrow({
      where: { customerId: k.user.id },
      orderBy: { id: "asc" },
    });
    await prisma.chatConversation.update({
      where: { id: oldest.id },
      data: { createdAt: new Date(Date.now() - DAY - 1000) },
    });
    const allowed = await createConv(k.cookie, w.A.id);
    expect(allowed.status).toBe(201);
    // TC-044: có cuộc mở + đã đủ 5 → 429 (kiểm hạn mức trước 409)
    await prisma.chatConversation.update({
      where: { id: oldest.id },
      data: { createdAt: new Date(Date.now() - DAY + 60_000) },
    });
    const limited = await createConv(k.cookie, w.A.id);
    expect(limited.status).toBe(429);
  });

  it("live-chat TC-045..TC-049: cụm gợi ý (slug, đơn sắp tới, đơn đã qua, huỷ)", async () => {
    // Cụm của trang đang xem
    const k = await fresh();
    let res = await call("get", "/api/chat/start", k.cookie, { query: { venueSlug: w.C.slug } });
    expect(res.body.data.suggestedVenueId).toBe(w.C.id);
    // Không có đơn, không có slug
    res = await call("get", "/api/chat/start", k.cookie);
    expect(res.body.data.suggestedVenueId).toBeNull();
    // Slug cụm ngừng / không tồn tại bị bỏ qua
    res = await call("get", "/api/chat/start", k.cookie, { query: { venueSlug: w.X.slug } });
    expect(res.body.data.suggestedVenueId).toBeNull();
    res = await call("get", "/api/chat/start", k.cookie, { query: { venueSlug: "khong-ton-tai" } });
    expect(res.status).toBe(200);

    const court = (venueId: number) => prisma.court.findFirstOrThrow({ where: { venueId } });
    const book = async (venueId: number, offsetMs: number, status: "CONFIRMED" | "CANCELLED") =>
      prisma.booking.create({
        data: {
          userId: k.user.id,
          courtId: (await court(venueId)).id,
          startAt: new Date(Date.now() + offsetMs),
          endAt: new Date(Date.now() + offsetMs + HOUR),
          totalPrice: new Prisma.Decimal(100_000),
          status,
        },
      });
    // TC-049: chỉ có đơn đã huỷ → không dùng
    await book(w.B.id, 5 * DAY, "CANCELLED");
    res = await call("get", "/api/chat/start", k.cookie);
    expect(res.body.data.suggestedVenueId).toBeNull();
    // TC-047: đơn đã qua, cụm của đơn mới hơn
    await book(w.C.id, -3 * DAY, "CONFIRMED");
    await book(w.A.id, -1 * DAY, "CONFIRMED");
    res = await call("get", "/api/chat/start", k.cookie);
    expect(res.body.data.suggestedVenueId).toBe(w.A.id);
    // TC-046: đơn sắp tới gần nhất thắng đơn đã qua và slug vô hiệu
    await book(w.B.id, 2 * DAY, "CONFIRMED");
    await book(w.C.id, 4 * DAY, "CONFIRMED");
    res = await call("get", "/api/chat/start", k.cookie, { query: { venueSlug: w.X.slug } });
    expect(res.body.data.suggestedVenueId).toBe(w.B.id);
  });

  it("live-chat TC-050, TC-051: venues chỉ cụm hoạt động, remainingToday", async () => {
    const k = await fresh();
    let res = await call("get", "/api/chat/start", k.cookie);
    const venues = res.body.data.venues as { id: number; onDuty: boolean; openTime: string }[];
    expect(venues.length).toBeLessThanOrEqual(50);
    expect(venues.some((v) => v.id === w.X.id)).toBe(false);
    expect(venues.find((v) => v.id === w.A.id)).toMatchObject({
      openTime: "06:00",
      closeTime: "23:00",
    });
    expect(res.body.data.remainingToday).toBe(5);
    await mkConv({ customerId: k.user.id, venueId: w.A.id, status: "CLOSED" });
    await mkConv({ customerId: k.user.id, venueId: w.A.id, status: "CLOSED" });
    res = await call("get", "/api/chat/start", k.cookie);
    expect(res.body.data.remainingToday).toBe(3);
  });
});
