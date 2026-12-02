import type { Server } from "node:http";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import {
  HOUR,
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  dbMessages,
  inboxSend,
  mkConv,
  newId,
  sendAs,
} from "../../../test/chatFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { type StreamHandle, openStream, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { CHAT_CUSTOMER_PER_15_MIN, CHAT_USER_PER_15_MIN } from "./chat.config";
import { runChatMaintenance } from "./chat.maintenance";
import { createChatCustomerLimiter } from "./chat.rateLimit";
import { createChatRouters } from "./chat.routes";
import { resetTypingThrottle } from "./chat.send.service";

// live-chat review bảo mật + code (2026-12-02): TB-2, T-1, T-3, T-5, T-6, 2.1, 2.2, 2.3, 3.2, 3.4, 3.5
let w: ChatWorld;
let server: Server;
let url: string;
const open: StreamHandle[] = [];

const stream = async (cookie: string, headers: Record<string, string> = {}, query = "") => {
  const s = await openStream(url, cookie, headers, query);
  open.push(s);
  if (s.status === 200) await s.waitFor((e) => e.event === "ready");
  return s;
};
const ready = (s: StreamHandle) =>
  s.events.find((e) => e.event === "ready")?.data as { resume: string; lastEventId: number | null };

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
  ({ server, url } = await startServer());
});
afterEach(async () => {
  for (const s of open.splice(0)) s.close();
  await vi.waitFor(() => expect(hub.size()).toBe(0));
  hub.resetOptions();
  resetTypingThrottle();
  vi.restoreAllMocks();
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const openConv = async (venueId = w.C.id) => {
  const k = await createCustomer({ name: "Khách review" });
  const id = (await createConv(k.cookie, venueId)).body.data.conversation.id as number;
  return { k, id };
};

describe("live-chat review bảo mật", () => {
  it("live-chat TB-2: trần luồng theo IP → 503 SERVER_BUSY; đóng bớt thì mở lại được", async () => {
    hub.configure({ maxPerIp: 2 });
    const a = await stream((await createCustomer()).cookie);
    await stream((await createCustomer()).cookie);
    const third = await openStream(url, (await createCustomer()).cookie);
    expect(third.status).toBe(503);
    expect(((await third.json()) as { error: { code: string } }).error.code).toBe("SERVER_BUSY");
    a.close();
    await vi.waitFor(() => expect(hub.size()).toBe(1));
    expect((await stream((await createCustomer()).cookie)).status).toBe(200);
  });

  it("live-chat TB-2: CUSTOMER tối đa 80% trần tiến trình, nhân viên vẫn vào được phần còn lại", async () => {
    hub.configure({ maxTotal: 5, customerShare: 0.4, maxPerIp: 100 }); // khách tối đa 2
    await stream((await createCustomer()).cookie);
    await stream((await createCustomer()).cookie);
    const blocked = await openStream(url, (await createCustomer()).cookie);
    expect(blocked.status).toBe(503);
    expect((await stream(w.NVA.cookie)).status).toBe(200);
    expect((await stream(w.QL.cookie)).status).toBe(200);
  });

  it("live-chat T-1: mốc Last-Event-ID / lastEventId ngoài phạm vi người xem → resync, không gửi tin", async () => {
    const { k, id } = await openConv();
    const mark = (await sendAs(k.cookie, id, "mốc riêng")).body.data.id as number;
    const other = await createCustomer();
    const viaQuery = await stream(other.cookie, {}, `?lastEventId=${mark}`);
    expect(ready(viaQuery).resume).toBe("resync");
    const viaHeader = await stream(other.cookie, { "Last-Event-ID": String(mark) });
    expect(ready(viaHeader).resume).toBe("resync");
    expect(viaHeader.events.some((e) => e.event === "message")).toBe(false);
    // Nhân viên không được gán cụm của cuộc: cũng resync
    const nvc = await stream(w.NVC.cookie, {}, `?lastEventId=${mark}`);
    expect(ready(nvc).resume).toBe("resync");
    // Trong phạm vi thì bình thường
    expect(ready(await stream(w.NVA.cookie, {}, `?lastEventId=${mark}`)).resume).toBe("ok");
  });

  it("live-chat T-3: đăng xuất đóng các luồng SSE của đúng phiên đó bằng session-expired", async () => {
    const k = await createCustomer();
    const mine = [await stream(k.cookie), await stream(k.cookie)];
    const res = await call("post", "/api/auth/logout", k.cookie);
    expect(res.status).toBe(204);
    for (const s of mine) {
      await s.waitFor((e) => e.event === "session-expired", 2000);
      await s.waitEnd();
    }
  });

  it("live-chat T-3: phiên khác của cùng tài khoản không bị đóng khi một phiên đăng xuất", async () => {
    const k = await createCustomer();
    const second = `access_token=${jwt.sign({ tv: 0 }, env.JWT_SECRET, {
      algorithm: "HS256",
      subject: String(k.user.id),
      expiresIn: "1h",
    })}`;
    expect(second).not.toBe(k.cookie);
    const a = await stream(k.cookie);
    const b = await stream(second);
    await call("post", "/api/auth/logout", k.cookie);
    await a.waitFor((e) => e.event === "session-expired", 2000);
    await b.expectNone((e) => e.event === "session-expired", 300);
    expect(b.ended()).toBe(false);
  });

  it("live-chat T-6: nhân viên bị gỡ khỏi cụm giữa lúc đọc phạm vi và lúc khoá → không gửi được", async () => {
    const { id } = await openConv();
    const staff = await createCustomer({ role: "STAFF", name: "NV bị gỡ" });
    await prisma.staffVenue.create({ data: { userId: staff.user.id, venueId: w.C.id } });
    const original = prisma.chatConversation.findFirst.bind(prisma.chatConversation);
    const spy = vi.spyOn(prisma.chatConversation, "findFirst").mockImplementationOnce(((
      args: Parameters<typeof original>[0],
    ) => {
      const result = original(args);
      // sau khi đã đọc phạm vi (còn quyền), gỡ nhân viên khỏi cụm
      return result.then(async (r) => {
        await prisma.staffVenue.deleteMany({ where: { userId: staff.user.id } });
        return r;
      });
    }) as never);
    const before = await dbMessages(id);
    const res = await inboxSend(staff.cookie, id, "gửi khi vừa bị gỡ");
    spy.mockRestore();
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CHAT_NOT_FOUND");
    expect(await dbMessages(id)).toHaveLength(before.length);
  });

  it("live-chat T-5: khách 300 / 15 phút / tài khoản, nhân viên không bị áp trần này", async () => {
    const { chatRouter, inboxRouter } = createChatRouters({
      customerLimiter: createChatCustomerLimiter(3),
    });
    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use("/api/chat", chatRouter);
    a.use("/api/staff/inbox", inboxRouter);
    a.use(errorHandler);
    const k = await createCustomer();
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await request(a).get("/api/chat/unread").set("Cookie", k.cookie)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    for (let i = 0; i < 6; i++) {
      expect(
        (await request(a).get("/api/staff/inbox/unread").set("Cookie", w.NVA.cookie)).status,
      ).toBe(200);
    }
    expect([CHAT_CUSTOMER_PER_15_MIN, CHAT_USER_PER_15_MIN]).toEqual([300, 900]);
  });
});

describe("live-chat review code", () => {
  it("live-chat 3.2: ready kèm lastEventId = id tin mới nhất trong phạm vi người xem (null khi chưa có tin)", async () => {
    const empty = await createCustomer();
    expect(ready(await stream(empty.cookie)).lastEventId).toBeNull();
    const { k, id } = await openConv();
    const last = (await sendAs(k.cookie, id, "mới nhất")).body.data.id as number;
    expect(ready(await stream(k.cookie)).lastEventId).toBe(last);
    // tin của khách khác (ngoài phạm vi khách này) không làm đổi mốc
    const other = await createCustomer();
    await createConv(other.cookie, w.B.id, { text: "ngoài phạm vi" });
    expect(ready(await stream(k.cookie)).lastEventId).toBe(last);
  });

  it("live-chat 2.3: gửi bù lỗi → resync và log cảnh báo chỉ có tên lỗi, không nội dung", async () => {
    const { k } = await openConv();
    const log = captureLogs();
    vi.spyOn(prisma.chatMessage, "findFirst").mockRejectedValueOnce(new Error("DB lỗi LOG-MARK-2"));
    const s = await stream(k.cookie, { "Last-Event-ID": "5" });
    log.stop();
    expect(ready(s).resume).toBe("resync");
    expect(log.messages("warn").some((m) => m.includes("gửi bù tin thất bại: Error"))).toBe(true);
    expect(log.lines.join("\n")).not.toContain("LOG-MARK-2");
  });

  it("live-chat 2.2: gửi song song – id tăng thì created_at không giảm (đọc giờ sau khi khoá)", async () => {
    const { k, id } = await openConv();
    const results = await Promise.all([
      ...Array.from({ length: 8 }, () => sendAs(k.cookie, id)),
      ...Array.from({ length: 8 }, () => inboxSend(w.NVA.cookie, id)),
    ]);
    expect(results.every((r) => r.status === 201)).toBe(true);
    const msgs = await dbMessages(id);
    for (let i = 1; i < msgs.length; i++) {
      expect(msgs[i]!.createdAt.getTime()).toBeGreaterThanOrEqual(msgs[i - 1]!.createdAt.getTime());
    }
  });

  it("live-chat 3.4: hai lần đọc song song cùng mốc chỉ phát đúng 1 sự kiện read", async () => {
    const { k, id } = await openConv();
    await inboxSend(w.NVA.cookie, id, "để đọc");
    const last = (await dbMessages(id)).at(-1)!.id;
    const s = await stream(k.cookie);
    await Promise.all(
      [1, 2, 3].map(() =>
        call("post", `/api/chat/conversations/${id}/read`, k.cookie, { body: { upToId: last } }),
      ),
    );
    await s.waitFor((e) => e.event === "read", 2000);
    await s.expectNone(() => false, 200);
    expect(s.events.filter((e) => e.event === "read")).toHaveLength(1);
  });

  it("live-chat 3.5: clientMsgId đã dùng cho cuộc / tin khác của chính người gửi → 400, không 409 / 500", async () => {
    const first = await openConv();
    const sent = await call(
      "post",
      `/api/chat/conversations/${first.id}/messages`,
      first.k.cookie,
      {
        body: { text: "một", clientMsgId: newId() },
      },
    );
    const usedId = sent.body.data.clientMsgId as string;
    // tạo cuộc mới (sau khi đóng cuộc cũ) với mã tin đã dùng
    await call("post", `/api/chat/conversations/${first.id}/close`, first.k.cookie);
    const create = await createConv(first.k.cookie, w.C.id, { clientMsgId: usedId });
    expect(create.status).toBe(400);
    expect(create.body.error.code).toBe("BAD_REQUEST");
    expect(
      await prisma.chatConversation.count({
        where: { customerId: first.k.user.id, status: "OPEN" },
      }),
    ).toBe(0);
    // gửi vào cuộc khác với mã đã dùng
    const second = await createConv(first.k.cookie, w.C.id);
    const id2 = second.body.data.conversation.id as number;
    const reuse = await call("post", `/api/chat/conversations/${id2}/messages`, first.k.cookie, {
      body: { text: "hai", clientMsgId: usedId },
    });
    expect(reuse.status).toBe(400);
  });

  it("live-chat 2.1: một cuộc lỗi không chặn các cuộc còn lại; các bước độc lập nhau", async () => {
    const ks = [await createCustomer(), await createCustomer(), await createCustomer()];
    const ids: number[] = [];
    for (const k of ks) {
      ids.push(
        (
          await mkConv({
            customerId: k.user.id,
            venueId: w.D.id,
            lastMessageAt: new Date(Date.now() - 30 * HOUR),
          })
        ).id,
      );
    }
    const old = await mkConv({
      customerId: ks[0]!.user.id,
      venueId: w.D.id,
      status: "CLOSED",
      closedAt: new Date(Date.now() - 100 * 24 * HOUR),
    });
    const log = captureLogs();
    // Cuộc đầu tiên bị lỗi khi đóng; bước xoá 90 ngày cũng được thử dù bước đóng lỗi một phần
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("lỗi giả lập LOG-MARK-3"));
    const result = await runChatMaintenance(new Date(), { demoEmails: [] });
    log.stop();
    const closed = await prisma.chatConversation.count({
      where: { id: { in: ids }, status: "CLOSED" },
    });
    expect(closed).toBeGreaterThanOrEqual(2);
    expect(result.inactiveClosed).toBeGreaterThanOrEqual(2);
    expect(await prisma.chatConversation.findUnique({ where: { id: old.id } })).toBeNull();
    expect(log.messages("warn").some((m) => m.includes("đóng một cuộc lỗi: Error"))).toBe(true);
    expect(log.lines.join("\n")).not.toContain("LOG-MARK-3");
  });

  it("live-chat 2.1: bước đóng ném lỗi vẫn chạy bước xoá 90 ngày và bước demo", async () => {
    const k = await createCustomer();
    const old = await mkConv({
      customerId: k.user.id,
      venueId: w.D.id,
      status: "CLOSED",
      closedAt: new Date(Date.now() - 100 * 24 * HOUR),
    });
    vi.spyOn(prisma.chatConversation, "findMany").mockRejectedValue(new Error("lỗi bước đóng"));
    const result = await runChatMaintenance(new Date(), { demoEmails: [] });
    expect(result.inactiveClosed).toBe(0);
    expect(await prisma.chatConversation.findUnique({ where: { id: old.id } })).toBeNull();
  });
});
