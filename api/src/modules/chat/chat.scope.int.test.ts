import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  type ChatWorld,
  NOT_FOUND_BODY,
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
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// live-chat: phạm vi quyền và xác thực (TC-001, 003..007, 010, 012, 016, 022, 024, 052, 132, 181)
let w: ChatWorld;
let convA: number; // KA ↔ Ánh Dương
let convBm: number; // khách khác ↔ Bình Minh

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
  convA = (await createConv(w.KA.cookie, w.A.id)).body.data.conversation.id;
  const other = await createCustomer({ name: "Khách Bình Minh" });
  convBm = (await createConv(other.cookie, w.B.id, { text: "Bí mật Bình Minh" })).body.data
    .conversation.id;
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const chatRoutes = (id: number) =>
  [
    ["get", `/api/chat/conversations/${id}`],
    ["get", `/api/chat/conversations/${id}/messages`],
    ["post", `/api/chat/conversations/${id}/messages`, { text: "x", clientMsgId: newId() }],
    ["post", `/api/chat/conversations/${id}/read`, { upToId: 1 }],
    ["post", `/api/chat/conversations/${id}/typing`, {}],
    ["post", `/api/chat/conversations/${id}/close`, {}],
  ] as const;

const inboxRoutes = (id: number) =>
  [
    ["get", `/api/staff/inbox/conversations/${id}`],
    ["get", `/api/staff/inbox/conversations/${id}/messages`],
    ["post", `/api/staff/inbox/conversations/${id}/messages`, { text: "x", clientMsgId: newId() }],
    ["post", `/api/staff/inbox/conversations/${id}/read`, { upToId: 1 }],
    ["post", `/api/staff/inbox/conversations/${id}/typing`, {}],
    ["post", `/api/staff/inbox/conversations/${id}/close`, {}],
  ] as const;

describe("live-chat phạm vi", () => {
  it("live-chat TC-001: khách B gọi cuộc của A ở mọi route → 404 chuẩn, cùng body với id không tồn tại", async () => {
    const before = await dbMessages(convA);
    const conv = await dbConv(convA);
    for (const [method, url, body] of chatRoutes(convA)) {
      const res = await call(method, url, w.KB.cookie, body ? { body } : {});
      expect(res.status, url).toBe(404);
      expect(res.body, url).toEqual(NOT_FOUND_BODY);
    }
    for (const [method, url, body] of chatRoutes(999_999)) {
      const res = await call(method, url, w.KB.cookie, body ? { body } : {});
      expect(res.body, url).toEqual(NOT_FOUND_BODY);
    }
    expect(await dbMessages(convA)).toHaveLength(before.length);
    const after = await dbConv(convA);
    expect(after.status).toBe("OPEN");
    expect(after.customerLastReadId).toBe(conv.customerLastReadId);
  });

  it("live-chat TC-003: không cookie → 401 UNAUTHORIZED cho mọi route chat và Hộp thư (kể cả stream)", async () => {
    const urls: ["get" | "post", string][] = [
      ["get", "/api/chat/start"],
      ["get", "/api/chat/unread"],
      ["get", "/api/chat/stream"],
      ["get", "/api/chat/conversations"],
      ["post", "/api/chat/conversations"],
      ...chatRoutes(convA).map(([m, u]) => [m, u] as ["get" | "post", string]),
      ["get", "/api/staff/inbox/conversations"],
      ["get", "/api/staff/inbox/unread"],
      ...inboxRoutes(convA).map(([m, u]) => [m, u] as ["get" | "post", string]),
    ];
    for (const [method, url] of urls) {
      const res = await call(method, url);
      expect(res.status, url).toBe(401);
      expect(res.body.error.code, url).toBe("UNAUTHORIZED");
      expect(res.headers["content-type"], url).toMatch(/application\/json/);
    }
  });

  it("live-chat TC-004: nhân viên / Quản lý gọi route của khách → 403, không tạo cuộc", async () => {
    for (const who of [w.NVA, w.QL]) {
      for (const [method, url] of [
        ["get", "/api/chat/start"],
        ["get", "/api/chat/unread"],
        ["get", "/api/chat/conversations"],
      ] as const) {
        const res = await call(method, url, who.cookie);
        expect(res.status, url).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }
      const create = await createConv(who.cookie, w.A.id);
      expect(create.status).toBe(403);
      expect((await sendAs(who.cookie, convA)).status).toBe(403);
    }
    expect(await prisma.chatConversation.count({ where: { customerId: w.NVA.user.id } })).toBe(0);
  });

  it("live-chat TC-005: khách gọi Hộp thư → 403", async () => {
    for (const [method, url, body] of [
      ["get", "/api/staff/inbox/conversations"],
      ["get", "/api/staff/inbox/unread"],
      ...inboxRoutes(convA).filter(
        (r) =>
          r[1].endsWith(`/${convA}`) ||
          r[1].endsWith("/close") ||
          (r[1].endsWith("/messages") && r[0] === "post"),
      ),
    ] as ["get" | "post", string, object?][]) {
      const res = await call(method, url, w.KA.cookie, body ? { body } : {});
      expect(res.status, url).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("live-chat TC-006, TC-052: NV-A chỉ thấy cụm của mình; cụm chưa gán chỉ Quản lý thấy", async () => {
    const e = await createCustomer();
    const convE = (await createConv(e.cookie, w.E.id)).body.data.conversation.id;
    const ids = (res: { body: { data: { id: number }[] } }) => res.body.data.map((c) => c.id);
    const nva = await call("get", "/api/staff/inbox/conversations", w.NVA.cookie);
    expect(ids(nva)).toContain(convA);
    expect(ids(nva)).not.toContain(convBm);
    expect(ids(nva)).not.toContain(convE);
    for (const nv of [w.NVB, w.NVC]) {
      const r = await call("get", "/api/staff/inbox/conversations", nv.cookie);
      expect(ids(r)).not.toContain(convE);
    }
    const ql = await call("get", "/api/staff/inbox/conversations", w.QL.cookie);
    expect(ids(ql)).toEqual(expect.arrayContaining([convA, convBm, convE]));
  });

  it("live-chat TC-007: NV-A gọi cuộc Bình Minh ở mọi route → 404 chuẩn, không lộ nội dung", async () => {
    for (const [method, url, body] of inboxRoutes(convBm)) {
      const res = await call(method, url, w.NVA.cookie, body ? { body } : {});
      expect(res.status, url).toBe(404);
      expect(res.body, url).toEqual(NOT_FOUND_BODY);
      expect(JSON.stringify(res.body)).not.toContain("Bí mật");
    }
    expect((await dbMessages(convBm)).some((m) => m.senderId === w.NVA.user.id)).toBe(false);
  });

  it("live-chat TC-010, TC-012: gỡ staff_venues / ngừng nhân viên có hiệu lực ngay ở request kế tiếp", async () => {
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.C.id)).body.data.conversation.id as number;
    const sent = await inboxSend(w.NVB.cookie, id, "Tin của NV-B");
    expect(sent.status).toBe(201);
    expect((await call("get", `/api/staff/inbox/conversations/${id}`, w.NVB.cookie)).status).toBe(
      200,
    );
    await prisma.staffVenue.deleteMany({ where: { userId: w.NVB.user.id, venueId: w.C.id } });
    for (const [method, url, body] of inboxRoutes(id)) {
      const res = await call(method, url, w.NVB.cookie, body ? { body } : {});
      expect(res.status, url).toBe(404);
    }
    // Tin đã gửi giữ nguyên tên người gửi
    const asCustomer = await call("get", `/api/chat/conversations/${id}/messages`, k.cookie);
    expect(
      (asCustomer.body.data as { text: string; sender: { name: string } | null }[]).find(
        (m) => m.text === "Tin của NV-B",
      )?.sender?.name,
    ).toBe("Nhân viên B");
    await prisma.staffVenue.create({ data: { userId: w.NVB.user.id, venueId: w.C.id } });

    await prisma.user.update({
      where: { id: w.NVA.user.id },
      data: { isActive: false, tokenVersion: { increment: 1 } },
    });
    const res = await call("get", "/api/staff/inbox/conversations", w.NVA.cookie);
    expect(res.status).toBe(401);
    await prisma.user.update({
      where: { id: w.NVA.user.id },
      data: { isActive: true },
    });
    // cookie cũ vẫn hỏng (token_version tăng)
    expect((await call("get", "/api/staff/inbox/unread", w.NVA.cookie)).status).toBe(401);
    const fresh = await prisma.user.findUniqueOrThrow({ where: { id: w.NVA.user.id } });
    await prisma.user.update({ where: { id: fresh.id }, data: { tokenVersion: 0 } });
  });

  it("live-chat TC-016: :id sai → 400 BAD_REQUEST", async () => {
    for (const id of ["abc", "0", "-1", "1.5", "99999999999"]) {
      const res = await call("get", `/api/chat/conversations/${id}`, w.KA.cookie);
      expect(res.status, id).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
  });

  it("live-chat TC-022: không đặt DEMO_READONLY_EMAILS → NV-A và Quản lý thấy cả cuộc của khách thật", async () => {
    const res = await call("get", "/api/staff/inbox/conversations", w.QL.cookie);
    expect((res.body.data as { id: number }[]).map((c) => c.id)).toContain(convBm);
  });

  it("live-chat TC-024: DTO phía khách không có id nhân viên, không SĐT / email", async () => {
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.A.id)).body.data.conversation.id as number;
    await inboxSend(w.NVA.cookie, id, "Chào bạn");
    const res = await call("get", `/api/chat/conversations/${id}/messages`, k.cookie);
    const staffMsg = (res.body.data as { sender: Record<string, unknown> | null }[]).find(
      (m) => m.sender?.["role"] === "STAFF",
    );
    expect(staffMsg?.sender).toEqual({ name: "Nhân viên A", role: "STAFF" });
    const detail = await call("get", `/api/chat/conversations/${id}`, k.cookie);
    expect(JSON.stringify(detail.body)).not.toMatch(/phone|email/i);
    expect(JSON.stringify(res.body)).not.toMatch(/phone|email/i);
  });

  it("live-chat TC-132: GET /conversations chỉ liệt kê cuộc của chính khách", async () => {
    const kb = await createCustomer();
    const mine = await mkConv({ customerId: kb.user.id, venueId: w.A.id, status: "CLOSED" });
    await mkConv({ customerId: w.KA.user.id, venueId: w.A.id, status: "CLOSED" });
    const res = await call("get", "/api/chat/conversations", kb.cookie);
    expect((res.body.data as { id: number }[]).map((c) => c.id)).toEqual([mine.id]);
  });

  it("live-chat TC-181: /api/staff/inbox/* không chạy requireAuth hai lần (đường dẫn lạ → 404 từ router chat)", async () => {
    const res = await call("get", "/api/staff/inbox/khong-co", w.NVA.cookie);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    // /api/staff/venues vẫn do staffRouter xử lý
    expect((await call("get", "/api/staff/venues", w.NVA.cookie)).status).toBe(200);
  });
});
