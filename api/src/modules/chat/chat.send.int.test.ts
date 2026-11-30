import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer, postBookingBody } from "../../../test/bookingFixtures";
import {
  HOUR,
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  dbConv,
  dbMessages,
  inboxSend,
  mkConv,
  newId,
  sendAs,
} from "../../../test/chatFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData, vnTime } from "../../../test/venueFixtures";

// live-chat: gửi tin, idempotent, đóng cuộc, song song (TC-014, 015, 025, 053, 055..070, 080..090, 126..128)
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

// Khách mới + cuộc đang mở ở cụm `venueId`
const open = async (venueId = w.C.id) => {
  const k = await createCustomer({ name: "Khách chat" });
  const res = await createConv(k.cookie, venueId);
  return { k, id: res.body.data.conversation.id as number };
};

describe("live-chat gửi tin", () => {
  it("live-chat TC-055: 201 MessageDto, cập nhật last_* và mốc đọc của người gửi", async () => {
    const { k, id } = await open();
    const res = await sendAs(k.cookie, id, "Xin chào nhé");
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      kind: "TEXT",
      text: "Xin chào nhé",
      sender: { role: "CUSTOMER", name: "Khách chat" },
    });
    expect(new Date(res.body.data.createdAt).toISOString()).toBe(res.body.data.createdAt);
    const conv = await dbConv(id);
    expect(conv.lastMessageId).toBe(res.body.data.id);
    expect(conv.lastCustomerMessageId).toBe(res.body.data.id);
    expect(conv.customerLastReadId).toBe(res.body.data.id);
  });

  it("live-chat TC-056, TC-058: 1000 ký tự ok, 1001 / rỗng / chỉ khoảng trắng → 400, không lưu", async () => {
    const { k, id } = await open();
    expect((await sendAs(k.cookie, id, "a".repeat(1000))).status).toBe(201);
    expect((await sendAs(k.cookie, id, "a".repeat(999))).status).toBe(201);
    const before = (await dbMessages(id)).length;
    for (const text of ["a".repeat(1001), "", "   ", "\n\n", "\t", " "]) {
      expect((await sendAs(k.cookie, id, text)).status, JSON.stringify(text)).toBe(400);
    }
    expect((await dbMessages(id)).length).toBe(before);
  });

  it("live-chat TC-025, TC-026, TC-087: trường thừa → 400 (strict)", async () => {
    const { k, id } = await open();
    const url = `/api/chat/conversations/${id}/messages`;
    for (const extra of [
      { senderId: 1 },
      { sender_role: "ADMIN" },
      { kind: "SYSTEM" },
      { attachments: [] },
      { imageUrl: "https://x" },
    ]) {
      const res = await call("post", url, k.cookie, {
        body: { text: "x", clientMsgId: newId(), ...extra },
      });
      expect(res.status, JSON.stringify(extra)).toBe(400);
    }
    const typing = await call("post", `/api/chat/conversations/${id}/typing`, k.cookie, {
      body: { x: 1 },
    });
    expect(typing.status).toBe(400);
  });

  it("live-chat TC-065, TC-067: gửi lại cùng clientMsgId → 200 tin cũ, kể cả text khác", async () => {
    const { k, id } = await open();
    const clientMsgId = newId();
    const body = { text: "Một lần", clientMsgId };
    const first = await call("post", `/api/chat/conversations/${id}/messages`, k.cookie, { body });
    const again = await call("post", `/api/chat/conversations/${id}/messages`, k.cookie, { body });
    const changed = await call("post", `/api/chat/conversations/${id}/messages`, k.cookie, {
      body: { text: "Khác", clientMsgId },
    });
    expect([first.status, again.status, changed.status]).toEqual([201, 200, 200]);
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(changed.body.data.text).toBe("Một lần");
    expect((await dbMessages(id)).filter((m) => m.clientMsgId === clientMsgId)).toHaveLength(1);
  });

  it("live-chat TC-066: 5 request song song cùng clientMsgId → 1 tin, cùng id, không 500", async () => {
    const { k, id } = await open();
    const body = { text: "Song song", clientMsgId: newId() };
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        call("post", `/api/chat/conversations/${id}/messages`, k.cookie, { body }),
      ),
    );
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    expect((await dbMessages(id)).filter((m) => m.clientMsgId === body.clientMsgId)).toHaveLength(
      1,
    );
  });

  it("live-chat TC-068: hai người khác nhau dùng cùng clientMsgId → 2 tin riêng", async () => {
    const { k, id } = await open();
    const clientMsgId = newId();
    const a = await call("post", `/api/chat/conversations/${id}/messages`, k.cookie, {
      body: { text: "Khách", clientMsgId },
    });
    const b = await call("post", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie, {
      body: { text: "Nhân viên", clientMsgId },
    });
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.data.id).not.toBe(b.body.data.id);
  });

  it("live-chat TC-069: 10 tin song song (khách 5 + nhân viên 5) → đủ 10, không deadlock", async () => {
    const { k, id } = await open();
    const before = (await dbMessages(id)).length;
    const results = await Promise.all([
      ...Array.from({ length: 5 }, (_, i) => sendAs(k.cookie, id, `K${i}`)),
      ...Array.from({ length: 5 }, (_, i) => inboxSend(w.NVA.cookie, id, `N${i}`)),
    ]);
    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201));
    const msgs = await dbMessages(id);
    expect(msgs).toHaveLength(before + 10);
    expect((await dbConv(id)).lastMessageId).toBe(Math.max(...msgs.map((m) => m.id)));
  });

  it("live-chat TC-070: 30 tin song song từ 3 bên + read + close → không 500, không tin sau khi đóng", async () => {
    const { k, id } = await open();
    const ops = [
      ...Array.from({ length: 10 }, () => sendAs(k.cookie, id)),
      ...Array.from({ length: 10 }, () => inboxSend(w.NVA.cookie, id)),
      ...Array.from({ length: 10 }, () => inboxSend(w.QL.cookie, id)),
      call("post", `/api/chat/conversations/${id}/read`, k.cookie, { body: { upToId: 1 } }),
      call("post", `/api/staff/inbox/conversations/${id}/close`, w.QL.cookie),
    ];
    const results = await Promise.all(ops);
    for (const r of results)
      expect([200, 201, 204, 409], JSON.stringify(r.body)).toContain(r.status);
    const conv = await dbConv(id);
    expect(conv.status).toBe("CLOSED");
    const sent = results.slice(0, 30).filter((r) => r.status === 201).length;
    const msgs = await dbMessages(id);
    expect(msgs.filter((m) => m.kind === "TEXT")).toHaveLength(1 + sent);
    const lastText = msgs.filter((m) => m.kind === "TEXT").at(-1);
    expect(lastText && lastText.createdAt.getTime() <= (conv.closedAt?.getTime() ?? 0) + 1).toBe(
      true,
    );
    expect(msgs.filter((m) => m.kind === "SYSTEM")).toHaveLength(1);
  });

  it("live-chat TC-071: gửi tin song song với đặt sân của cùng khách → không deadlock, đặt trùng vẫn 409", async () => {
    const { k, id } = await open(w.A.id);
    const court = await prisma.court.findFirstOrThrow({ where: { venueId: w.A.id } });
    const startAt = vnTime(1, 9);
    const body = {
      courtId: court.id,
      startAt: startAt.toISOString(),
      endAt: vnTime(1, 10).toISOString(),
    };
    const other = await createCustomer();
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => sendAs(k.cookie, id)),
      postBookingBody(k.cookie, body),
      postBookingBody(other.cookie, body),
    ]);
    expect(results.slice(0, 5).every((r) => r.status === 201)).toBe(true);
    expect(
      results
        .slice(5)
        .map((r) => r.status)
        .sort(),
    ).toEqual([201, 409]);
  });

  it("live-chat TC-080: gửi / typing / close vào cuộc đã đóng → 409 CHAT_CLOSED, không lưu", async () => {
    const k = await createCustomer();
    const conv = await mkConv({ customerId: k.user.id, venueId: w.C.id, status: "CLOSED" });
    const before = await dbMessages(conv.id);
    for (const res of [
      await sendAs(k.cookie, conv.id),
      await inboxSend(w.NVA.cookie, conv.id),
      await call("post", `/api/chat/conversations/${conv.id}/typing`, k.cookie),
      await call("post", `/api/chat/conversations/${conv.id}/close`, k.cookie),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CHAT_CLOSED");
    }
    expect(await dbMessages(conv.id)).toHaveLength(before.length);
  });

  it("live-chat TC-081: close và gửi tin song song → không có tin sau closed_at", async () => {
    const { k, id } = await open();
    const [close, send] = await Promise.all([
      call("post", `/api/chat/conversations/${id}/close`, k.cookie),
      sendAs(k.cookie, id, "Sát giờ"),
    ]);
    expect(close.status).toBe(200);
    expect([201, 409]).toContain(send.status);
    const conv = await dbConv(id);
    const msgs = await dbMessages(id);
    const system = msgs.find((m) => m.kind === "SYSTEM");
    const texts = msgs.filter((m) => m.kind === "TEXT");
    for (const m of texts) expect(m.id).toBeLessThan(system?.id ?? 0);
    expect(conv.closedAt).not.toBeNull();
  });

  it("live-chat TC-082, TC-083: quá 24 giờ → đóng lười INACTIVE + 409; 23h59 còn gửi được", async () => {
    const stale = await open();
    await prisma.chatConversation.update({
      where: { id: stale.id },
      data: { lastMessageAt: new Date(Date.now() - 24 * HOUR - 60_000) },
    });
    const res = await sendAs(stale.k.cookie, stale.id, "Trễ");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CHAT_CLOSED");
    const conv = await dbConv(stale.id);
    expect(conv).toMatchObject({ status: "CLOSED", closeReason: "INACTIVE", openCustomerId: null });
    const msgs = await dbMessages(stale.id);
    expect(msgs.at(-1)).toMatchObject({ kind: "SYSTEM", body: "CLOSED_INACTIVE" });
    expect(msgs.some((m) => m.body === "Trễ")).toBe(false);

    const near = await open();
    await prisma.chatConversation.update({
      where: { id: near.id },
      data: { lastMessageAt: new Date(Date.now() - 24 * HOUR + 60_000) },
    });
    expect((await sendAs(near.k.cookie, near.id)).status).toBe(201);
    expect((await dbConv(near.id)).status).toBe("OPEN");
  });

  it("live-chat TC-085, TC-086: XSS / SQL lưu và trả nguyên văn", async () => {
    const { k, id } = await open();
    const samples = [
      "<img src=x onerror=alert(1)>",
      "https://lua-dao.example",
      "<script>alert(1)</script>",
      "'; DROP TABLE chat_messages; --",
      "' OR 1=1 --",
    ];
    for (const text of samples) {
      const res = await sendAs(k.cookie, id, text);
      expect(res.status).toBe(201);
      expect(res.body.data.text).toBe(text);
    }
    const list = await call("get", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie);
    expect(list.status).toBe(200);
    const texts = (list.body.data as { text: string }[]).map((m) => m.text);
    for (const text of samples) expect(texts).toContain(text);
  });

  it("live-chat TC-088: sender_role lưu theo vai trò lúc gửi, đổi vai trò sau không đổi tin cũ", async () => {
    const { id } = await open();
    const staff = await createCustomer({ role: Role.STAFF, name: "NV đổi vai" });
    await prisma.staffVenue.create({ data: { userId: staff.user.id, venueId: w.C.id } });
    const sent = await inboxSend(staff.cookie, id);
    await prisma.user.update({ where: { id: staff.user.id }, data: { role: Role.ADMIN } });
    const row = await prisma.chatMessage.findUniqueOrThrow({ where: { id: sent.body.data.id } });
    expect(row.senderRole).toBe("STAFF");
  });

  it("live-chat TC-089, TC-090: hai nhân viên cùng trả lời; Quản lý trả lời cụm chưa gán; khách không thấy id", async () => {
    const { k, id } = await open();
    const a = await inboxSend(w.NVA.cookie, id, "A trả lời");
    const b = await inboxSend(w.NVB.cookie, id, "B trả lời");
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.data.sender).toMatchObject({
      id: w.NVA.user.id,
      name: "Nhân viên A",
      role: "STAFF",
    });
    expect(b.body.data.sender.name).toBe("Nhân viên B");

    const empty = await createCustomer();
    const emptyConv = (await createConv(empty.cookie, w.E.id)).body.data.conversation.id as number;
    const ql = await inboxSend(w.QL.cookie, emptyConv, "Quản lý đây");
    expect(ql.status).toBe(201);
    expect((await dbMessages(emptyConv)).at(-1)?.senderRole).toBe("ADMIN");
    const asCustomer = await call(
      "get",
      `/api/chat/conversations/${emptyConv}/messages`,
      empty.cookie,
    );
    const fromQl = (asCustomer.body.data as { sender: Record<string, unknown> | null }[]).at(-1);
    expect(fromQl?.sender).toEqual({ name: "Quản lý Chat", role: "ADMIN" });
    const staffMsgs = await call("get", `/api/chat/conversations/${id}/messages`, k.cookie);
    for (const m of staffMsgs.body.data as { sender: { id?: number; role: string } | null }[]) {
      if (m.sender && m.sender.role !== "CUSTOMER") expect(m.sender).not.toHaveProperty("id");
    }
  });

  it("live-chat TC-053: cụm bị ngừng khi cuộc đang mở → vẫn gửi được; tạo cuộc mới 422", async () => {
    const venue = await prisma.venue.create({
      data: {
        name: `${w.run} Tạm ngừng`,
        slug: `qa-ngung-${Date.now()}`,
        address: "x",
        openTime: "00:00",
        closeTime: "24:00",
      },
    });
    await prisma.staffVenue.create({ data: { userId: w.NVA.user.id, venueId: venue.id } });
    const k = await createCustomer();
    const id = (await createConv(k.cookie, venue.id)).body.data.conversation.id as number;
    await prisma.venue.update({ where: { id: venue.id }, data: { isActive: false } });
    expect((await sendAs(k.cookie, id)).status).toBe(201);
    expect((await inboxSend(w.NVA.cookie, id)).status).toBe(201);
    await call("post", `/api/chat/conversations/${id}/close`, k.cookie);
    expect((await createConv(k.cookie, venue.id)).status).toBe(422);
    await prisma.staffVenue.deleteMany({ where: { venueId: venue.id } });
  });

  it("live-chat TC-014, TC-015: phiên đã đổi mật khẩu / tài khoản bị ngừng → 401, không tạo tin", async () => {
    const { k, id } = await open();
    await prisma.user.update({
      where: { id: k.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const res = await sendAs(k.cookie, id);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");

    const k2 = await createCustomer();
    await prisma.user.update({ where: { id: k2.user.id }, data: { isActive: false } });
    expect((await call("get", "/api/chat/start", k2.cookie)).status).toBe(401);
    expect((await createConv(k2.cookie, w.A.id)).status).toBe(401);
    expect(await prisma.chatConversation.count({ where: { customerId: k2.user.id } })).toBe(0);
  });

  it("live-chat TC-126, TC-127, TC-128: kết thúc bởi khách / nhân viên / Quản lý, song song 1 × 200", async () => {
    const byCustomer = await open();
    const res = await call(
      "post",
      `/api/chat/conversations/${byCustomer.id}/close`,
      byCustomer.k.cookie,
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "CLOSED", closeReason: "CUSTOMER" });
    const conv = await dbConv(byCustomer.id);
    expect(conv).toMatchObject({ closedById: byCustomer.k.user.id, openCustomerId: null });
    expect((await dbMessages(byCustomer.id)).at(-1)).toMatchObject({
      kind: "SYSTEM",
      body: "CLOSED_BY_CUSTOMER",
    });
    // khách mở cuộc mới được ngay
    expect((await createConv(byCustomer.k.cookie, w.C.id)).status).toBe(201);

    for (const staff of [w.NVA, w.QL]) {
      const o = await open();
      const closed = await call(
        "post",
        `/api/staff/inbox/conversations/${o.id}/close`,
        staff.cookie,
      );
      expect(closed.status).toBe(200);
      expect(await dbConv(o.id)).toMatchObject({ closeReason: "STAFF", closedById: staff.user.id });
      expect((await dbMessages(o.id)).at(-1)?.body).toBe("CLOSED_BY_STAFF");
      const again = await call(
        "post",
        `/api/staff/inbox/conversations/${o.id}/close`,
        staff.cookie,
      );
      expect(again.status).toBe(409);
    }

    const o = await open();
    const both = await Promise.all([
      call("post", `/api/staff/inbox/conversations/${o.id}/close`, w.NVA.cookie),
      call("post", `/api/chat/conversations/${o.id}/close`, o.k.cookie),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await dbMessages(o.id)).filter((m) => m.kind === "SYSTEM")).toHaveLength(1);
  });
});
