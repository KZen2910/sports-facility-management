import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  HOUR,
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  inboxSend,
  mkConv,
  sendAs,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// live-chat: Hộp thư (TC-008, 009, 023, 106, 115..121)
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

const list = (cookie: string, query: Record<string, unknown> = {}) =>
  call("get", "/api/staff/inbox/conversations", cookie, { query });
type Row = {
  id: number;
  unread: number;
  openedOffDuty: boolean;
  lastMessage: { text: string; senderRole: string; kind: string } | null;
  customer: Record<string, unknown>;
  venue: { id: number };
};

describe("live-chat Hộp thư", () => {
  it("live-chat TC-008, TC-009: venueId ngoài phạm vi → 200 rỗng; Quản lý lọc từng cụm kể cả cụm chưa gán", async () => {
    const kb = await createCustomer();
    const bm = (await createConv(kb.cookie, w.B.id)).body.data.conversation.id as number;
    const ke = await createCustomer();
    const em = (await createConv(ke.cookie, w.E.id)).body.data.conversation.id as number;
    const out = await list(w.NVA.cookie, { venueId: w.B.id });
    expect(out.status).toBe(200);
    expect(out.body.data).toEqual([]);
    expect(out.body.meta.total).toBe(0);
    const all = await list(w.QL.cookie);
    const ids = (all.body.data as Row[]).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining([bm, em]));
    const onlyE = await list(w.QL.cookie, { venueId: w.E.id });
    expect((onlyE.body.data as Row[]).map((c) => c.id)).toEqual([em]);
  });

  it("live-chat TC-023: chi tiết có customer { name, phone }, không email; Quản lý không demo thấy SĐT thật", async () => {
    const k = await createCustomer({ name: "Trần Khách", phone: "0912345678" });
    const id = (await createConv(k.cookie, w.A.id)).body.data.conversation.id as number;
    for (const who of [w.NVA, w.QL]) {
      const res = await call("get", `/api/staff/inbox/conversations/${id}`, who.cookie);
      expect(res.status).toBe(200);
      expect(res.body.data.customer).toMatchObject({ name: "Trần Khách", phone: "0912345678" });
      expect(JSON.stringify(res.body)).not.toMatch(/email|@test\.local/);
    }
  });

  it("live-chat TC-115: chi tiết có venue.slug, customer, tóm tắt ở đầu danh sách tin", async () => {
    const k = await createCustomer({ name: "Có tóm tắt", phone: "0900000001" });
    const id = (await createConv(k.cookie, w.A.id, { summary: ["Giá sân?"] })).body.data
      .conversation.id as number;
    const detail = await call("get", `/api/staff/inbox/conversations/${id}`, w.NVA.cookie);
    expect(detail.body.data.venue.slug).toBe(w.A.slug);
    const msgs = await call("get", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie);
    expect((msgs.body.data as { kind: string }[]).map((m) => m.kind)).toEqual(["SUMMARY", "TEXT"]);
    expect(msgs.body.data[0].sender).toMatchObject({ id: k.user.id, role: "CUSTOMER" });
  });

  it("live-chat TC-106, TC-119: unread = tin TEXT của khách chưa đọc; tin cuối cắt 80 ký tự, không có SĐT", async () => {
    const k = await createCustomer({ name: "Dài dòng", phone: "0911111111" });
    const id = (await createConv(k.cookie, w.A.id, { text: "a".repeat(1000), summary: ["x"] })).body
      .data.conversation.id as number;
    await sendAs(k.cookie, id, "tin hai");
    let row = ((await list(w.NVA.cookie, { venueId: w.A.id })).body.data as Row[]).find(
      (c) => c.id === id,
    );
    expect(row?.unread).toBe(2);
    expect(row?.customer).toEqual({ id: k.user.id, name: "Dài dòng" });
    const msgs = await call("get", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie);
    const lastId = (msgs.body.data as { id: number }[]).at(-1)?.id as number;
    await call("post", `/api/staff/inbox/conversations/${id}/read`, w.NVA.cookie, {
      body: { upToId: lastId },
    });
    row = ((await list(w.NVA.cookie, { venueId: w.A.id })).body.data as Row[]).find(
      (c) => c.id === id,
    );
    expect(row?.unread).toBe(0);

    const k2 = await createCustomer();
    const id2 = (await createConv(k2.cookie, w.A.id, { text: "b".repeat(1000) })).body.data
      .conversation.id as number;
    await inboxSend(w.NVA.cookie, id2, "c".repeat(500));
    const r2 = ((await list(w.NVA.cookie, { venueId: w.A.id })).body.data as Row[]).find(
      (c) => c.id === id2,
    );
    expect(r2?.lastMessage?.text).toBe("c".repeat(80));
    expect(r2?.lastMessage?.senderRole).toBe("STAFF");
    expect(JSON.stringify(r2)).not.toContain("phone");
  });

  it("live-chat TC-116, TC-117, TC-118: 25 cuộc → 20 + 5, thứ tự last_message_at, tham số sai → 400", async () => {
    const v = await prisma.venue.create({
      data: {
        name: `${w.run} Đông`,
        slug: `qa-dong-${Date.now()}`,
        address: "x",
        openTime: "00:00",
        closeTime: "24:00",
      },
    });
    const ids: number[] = [];
    for (let i = 0; i < 25; i++) {
      const k = await createCustomer();
      const c = await mkConv({
        customerId: k.user.id,
        venueId: v.id,
        lastMessageAt: new Date(Date.now() - i * 60_000),
        texts: [{ from: "CUSTOMER", body: `c${i}` }],
      });
      ids.push(c.id);
    }
    const p1 = await list(w.QL.cookie, { venueId: v.id });
    const p2 = await list(w.QL.cookie, { venueId: v.id, page: 2 });
    expect(p1.body.data).toHaveLength(20);
    expect(p2.body.data).toHaveLength(5);
    expect(p1.body.meta).toMatchObject({ page: 1, pageSize: 20, total: 25, totalPages: 2 });
    expect([...p1.body.data, ...p2.body.data].map((c: Row) => c.id)).toEqual(ids);
    // trang vượt số trang → trang cuối (clampPage chung)
    expect((await list(w.QL.cookie, { venueId: v.id, page: 50 })).body.meta.page).toBe(2);
    for (const query of [{ page: 0 }, { page: -1 }, { page: "abc" }, { status: "XYZ" }]) {
      expect((await list(w.QL.cookie, query)).status, JSON.stringify(query)).toBe(400);
    }
    // TC-118
    await mkConv({ customerId: (await createCustomer()).user.id, venueId: v.id, status: "CLOSED" });
    const closed = await list(w.QL.cookie, { venueId: v.id, status: "CLOSED" });
    expect(closed.body.data).toHaveLength(1);
    expect((await list(w.QL.cookie, { venueId: v.id })).body.meta.total).toBe(25);
    await prisma.chatConversation.deleteMany({ where: { venueId: v.id } });
    await prisma.venue.delete({ where: { id: v.id } });
  });

  it("live-chat TC-120, TC-121: lời nhắn ngoài giờ giữ nhãn; cuộc có tin mới nhất lên đầu", async () => {
    const v = await prisma.venue.create({
      data: {
        name: `${w.run} Đêm`,
        slug: `qa-dem-${Date.now()}`,
        address: "x",
        openTime: "06:00",
        closeTime: "23:00",
      },
    });
    const a = await createCustomer();
    const b = await createCustomer();
    const ca = await mkConv({
      customerId: a.user.id,
      venueId: v.id,
      openedOffDuty: true,
      lastMessageAt: new Date(Date.now() - 2 * HOUR),
      texts: [{ from: "CUSTOMER", body: "ngoài giờ" }],
    });
    const cb = await mkConv({
      customerId: b.user.id,
      venueId: v.id,
      lastMessageAt: new Date(Date.now() - 3 * HOUR),
      texts: [{ from: "CUSTOMER", body: "trong giờ" }],
    });
    let rows = (await list(w.QL.cookie, { venueId: v.id })).body.data as Row[];
    expect(rows.map((r) => r.id)).toEqual([ca.id, cb.id]);
    expect(rows[0]?.openedOffDuty).toBe(true);
    await sendAs(b.cookie, cb.id, "nhắn thêm");
    rows = (await list(w.QL.cookie, { venueId: v.id })).body.data as Row[];
    expect(rows.map((r) => r.id)).toEqual([cb.id, ca.id]);
    // nhân viên đã trả lời vẫn giữ nhãn
    await prisma.chatConversation.update({
      where: { id: ca.id },
      data: { lastMessageAt: new Date() },
    });
    await prisma.chatConversation.deleteMany({ where: { venueId: v.id } });
    await prisma.venue.delete({ where: { id: v.id } });
  });
});
