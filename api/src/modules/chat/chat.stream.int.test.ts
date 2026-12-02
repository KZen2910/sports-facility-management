import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import {
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  inboxSend,
  sendAs,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { type StreamHandle, openStream, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { resetTypingThrottle } from "./chat.send.service";

// live-chat: luồng SSE (TC-002, 003, 011, 013, 054, 101, 107..110, 125, 137, 146..175)
let w: ChatWorld;
let server: Server;
let url: string;
const open: StreamHandle[] = [];

const stream = async (cookie?: string, headers: Record<string, string> = {}, query = "") => {
  const s = await openStream(url, cookie, headers, query);
  open.push(s);
  if (s.status === 200) await s.waitFor((e) => e.event === "ready");
  return s;
};
const isMessage = (e: { event: string }) => e.event === "message";
const textsOf = (s: StreamHandle) =>
  s.events.filter(isMessage).map((e) => (e.data as { text: string }).text);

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
  vi.useRealTimers();
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// Khách mới + cuộc mở ở cụm Sao Mai (NV-A, NV-B, Quản lý thấy; NV-C không)
const openConv = async () => {
  const k = await createCustomer({ name: "Khách luồng" });
  const created = await createConv(k.cookie, w.C.id);
  return { k, id: created.body.data.conversation.id as number };
};

describe("live-chat SSE kết nối và header", () => {
  it("live-chat TC-003, TC-147, TC-148: không cookie / phiên hỏng / bị ngừng → 401 JSON, không mở luồng", async () => {
    const before = hub.size();
    const anon = await openStream(url);
    expect(anon.status).toBe(401);
    expect(anon.headers.get("content-type")).toMatch(/application\/json/);
    expect(((await anon.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");

    const old = await createCustomer();
    await prisma.user.update({
      where: { id: old.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const expired = await openStream(url, old.cookie);
    expect(expired.status).toBe(401);
    expect(((await expired.json()) as { error: { code: string } }).error.code).toBe(
      "SESSION_EXPIRED",
    );

    const off = await createCustomer();
    await prisma.user.update({ where: { id: off.user.id }, data: { isActive: false } });
    expect((await openStream(url, off.cookie)).status).toBe(401);
    expect(hub.size()).toBe(before);
  });

  it("live-chat TC-149, TC-150: header SSE, retry 2000, ready resume ok, không gửi tin cũ, không nén", async () => {
    const { k } = await openConv();
    const s = await stream(k.cookie, { "Accept-Encoding": "gzip" });
    expect(s.status).toBe(200);
    expect(s.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(s.headers.get("cache-control")).toBe("no-store, no-transform");
    expect(s.headers.get("x-accel-buffering")).toBe("no");
    expect(s.headers.get("connection")).toBe("keep-alive");
    expect(s.headers.get("content-encoding")).toBeNull();
    expect(s.raw()).toMatch(/^retry: 2000\n\n/);
    const ready = s.events.find((e) => e.event === "ready");
    expect(new Date((ready?.data as { serverTime: string }).serverTime).toString()).not.toBe(
      "Invalid Date",
    );
    expect((ready?.data as { resume: string }).resume).toBe("ok");
    expect(s.events.filter(isMessage)).toHaveLength(0);
    // Comment ghi tách rời sau ready (OPEN_FLUSH_DELAY_MS) để proxy (Vercel rewrite) đẩy phần mở đầu đi ngay
    await expect
      .poll(() => s.raw(), { timeout: 2000 })
      .toMatch(/event: ready\n[^\n]*\n\n: open\n\n/);
  });

  it("live-chat TC-149: STAFF và ADMIN cũng được mở luồng", async () => {
    expect((await stream(w.NVA.cookie)).status).toBe(200);
    expect((await stream(w.QL.cookie)).status).toBe(200);
  });
});

describe("live-chat SSE phân phối sự kiện", () => {
  it("live-chat TC-151, TC-152, TC-153, TC-154, TC-173, TC-002: tin tới đúng người ≤ 2 giây, không lộ sai phạm vi", async () => {
    const { k, id } = await openConv();
    const kTab1 = await stream(k.cookie);
    const kTab2 = await stream(k.cookie);
    const nva = await stream(w.NVA.cookie);
    const nvb = await stream(w.NVB.cookie);
    const nvc = await stream(w.NVC.cookie);
    const ql = await stream(w.QL.cookie);
    const kb = await stream(w.KB.cookie);

    const t0 = Date.now();
    const sent = await inboxSend(w.NVA.cookie, id, "NV trả lời");
    const got = await kTab1.waitFor(isMessage, 2000);
    expect(got.at - t0).toBeLessThan(2000);
    expect(got.id).toBe(String(sent.body.data.id));
    const data = got.data as { text: string; venueId: number; sender: Record<string, unknown> };
    expect(data).toMatchObject({ text: "NV trả lời", venueId: w.C.id });
    // khách không nhận id nhân viên; nhân viên nhận đủ
    expect(data.sender).toEqual({ name: "Nhân viên A", role: "STAFF" });
    const staffGot = await nvb.waitFor(isMessage, 2000);
    expect((staffGot.data as { sender: { id: number } }).sender.id).toBe(w.NVA.user.id);
    await kTab2.waitFor(isMessage, 2000);
    await nva.waitFor(isMessage, 2000); // người gửi cũng nhận ở tab của mình
    await ql.waitFor(isMessage, 2000);
    await nvc.expectNone(isMessage, 300);
    await kb.expectNone(isMessage, 0);
    expect(JSON.stringify([...kTab1.events, ...nva.events])).not.toMatch(/phone|email|0901234567/);

    // chỉ `message` có id:
    await kTab1.waitFor((e) => e.event === "typing", 50).catch(() => undefined);
    for (const e of kTab1.events) expect(e.id !== null).toBe(e.event === "message");
  });

  it("live-chat TC-054: tạo cuộc → conversation created + message tới NV-A, Quản lý; NV-C không nhận", async () => {
    const nva = await stream(w.NVA.cookie);
    const ql = await stream(w.QL.cookie);
    const nvc = await stream(w.NVC.cookie);
    const { id } = await openConv();
    for (const s of [nva, ql]) {
      const c = await s.waitFor((e) => e.event === "conversation", 2000);
      expect(c.data).toMatchObject({ conversationId: id, action: "created", status: "OPEN" });
      await s.waitFor(isMessage, 2000);
    }
    await nvc.expectNone((e) => e.event === "conversation" || isMessage(e), 200);
  });

  it("live-chat TC-011: nhân viên bị gỡ khỏi cụm không nhận message kể từ sự kiện kế tiếp", async () => {
    const { k, id } = await openConv();
    const nvb = await stream(w.NVB.cookie);
    await sendAs(k.cookie, id, "trước khi gỡ");
    await nvb.waitFor(
      (e) => isMessage(e) && (e.data as { text: string }).text === "trước khi gỡ",
      2000,
    );
    await prisma.staffVenue.deleteMany({ where: { userId: w.NVB.user.id, venueId: w.C.id } });
    try {
      await sendAs(k.cookie, id, "sau khi gỡ");
      await nvb.expectNone(
        (e) => isMessage(e) && (e.data as { text: string }).text === "sau khi gỡ",
        400,
      );
    } finally {
      await prisma.staffVenue.create({ data: { userId: w.NVB.user.id, venueId: w.C.id } });
    }
  });

  it("live-chat TC-013, TC-168: ngừng nhân viên / tăng token_version → session-expired rồi đóng", async () => {
    const { k, id } = await openConv();
    const staff = await createCustomer({ role: "STAFF", name: "NV sắp ngừng" });
    await prisma.staffVenue.create({ data: { userId: staff.user.id, venueId: w.C.id } });
    const s = await stream(staff.cookie);
    await prisma.user.update({
      where: { id: staff.user.id },
      data: { isActive: false, tokenVersion: { increment: 1 } },
    });
    await sendAs(k.cookie, id, "gửi sau khi ngừng");
    await s.waitFor((e) => e.event === "session-expired", 2000);
    await s.waitEnd();
    expect(textsOf(s)).not.toContain("gửi sau khi ngừng");

    const { k: k2, id: id2 } = await openConv();
    const ks = await stream(k2.cookie);
    await prisma.user.update({
      where: { id: k2.user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    await inboxSend(w.NVA.cookie, id2, "x");
    await ks.waitFor((e) => e.event === "session-expired", 2000);
    expect(ks.events.filter(isMessage)).toHaveLength(0);
  });

  it("live-chat TC-101, TC-107, TC-108, TC-109, TC-110: read / typing tới đúng bên, tên theo vai trò, throttle", async () => {
    const { k, id } = await openConv();
    const ks = await stream(k.cookie);
    const nva = await stream(w.NVA.cookie);
    const nvb = await stream(w.NVB.cookie);

    expect((await call("post", `/api/chat/conversations/${id}/typing`, k.cookie)).status).toBe(204);
    const t1 = await nva.waitFor((e) => e.event === "typing", 2000);
    expect(t1.data).toMatchObject({ conversationId: id, side: "customer", name: "Khách luồng" });
    // Lần hai < 2 giây: 204 nhưng không phát thêm
    await call("post", `/api/chat/conversations/${id}/typing`, k.cookie);
    await nva.expectNone(() => false, 100);
    expect(nva.events.filter((e) => e.event === "typing")).toHaveLength(1);
    await ks.expectNone((e) => e.event === "typing", 0);

    await call("post", `/api/staff/inbox/conversations/${id}/typing`, w.NVA.cookie);
    const toCustomer = await ks.waitFor((e) => e.event === "typing", 2000);
    expect(toCustomer.data).toMatchObject({ side: "staff", name: null });
    const toNvb = await nvb.waitFor(
      (e) => e.event === "typing" && (e.data as { side: string }).side === "staff",
      2000,
    );
    expect((toNvb.data as { name: string }).name).toBe("Nhân viên A");
    await nva.expectNone(
      (e) => e.event === "typing" && (e.data as { side: string }).side === "staff",
      0,
    );

    // read: chỉ phát khi mốc tăng
    const msgs = await call("get", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie);
    const lastId = (msgs.body.data as { id: number }[]).at(-1)?.id as number;
    await call("post", `/api/staff/inbox/conversations/${id}/read`, w.NVA.cookie, {
      body: { upToId: lastId },
    });
    const read = await ks.waitFor((e) => e.event === "read", 2000);
    expect(read.data).toEqual({ conversationId: id, side: "staff", upToId: lastId });
    await call("post", `/api/staff/inbox/conversations/${id}/read`, w.NVA.cookie, {
      body: { upToId: lastId },
    });
    await ks.expectNone(() => false, 100);
    expect(ks.events.filter((e) => e.event === "read")).toHaveLength(1);
  });

  it("live-chat TC-125, TC-126, TC-137: kết thúc / tự kết thúc / khách bị ngừng → conversation closed", async () => {
    const { k, id } = await openConv();
    const nva = await stream(w.NVA.cookie);
    await call("post", `/api/chat/conversations/${id}/close`, k.cookie);
    const c = await nva.waitFor((e) => e.event === "conversation", 2000);
    expect(c.data).toMatchObject({
      conversationId: id,
      action: "closed",
      status: "CLOSED",
      closeReason: "CUSTOMER",
    });
    await nva.waitFor(
      (e) =>
        isMessage(e) && (e.data as { systemCode?: string }).systemCode === "CLOSED_BY_CUSTOMER",
      2000,
    );

    const second = await openConv();
    const ks = await stream(second.k.cookie);
    await prisma.chatConversation.update({
      where: { id: second.id },
      data: { lastMessageAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    await sendAs(second.k.cookie, second.id).catch(() => undefined);
    const inactive = await ks.waitFor((e) => e.event === "conversation", 2000);
    expect(inactive.data).toMatchObject({ closeReason: "INACTIVE" });
  });
});

describe("live-chat SSE heartbeat, xoay luồng, giới hạn", () => {
  it("live-chat TC-155: heartbeat nhận ≥ 3 dòng ': ping' khi heartbeatMs nhỏ", async () => {
    hub.configure({ heartbeatMs: 50 });
    const s = await stream(w.KB.cookie);
    await new Promise((r) => setTimeout(r, 400));
    expect(s.comments.filter((c) => c === ": ping").length).toBeGreaterThanOrEqual(3);
  });

  it("live-chat TC-156, TC-169: rotate rồi máy chủ đóng; nối lại sau khi bị ngừng → 401", async () => {
    hub.configure({ rotateMs: 150, rotateJitterMs: 0 });
    const k = await createCustomer();
    const s = await stream(k.cookie);
    await s.waitFor((e) => e.event === "rotate", 2000);
    await s.waitEnd();
    expect(hub.size()).toBe(0);
    await prisma.user.update({
      where: { id: k.user.id },
      data: { isActive: false, tokenVersion: { increment: 1 } },
    });
    expect((await openStream(url, k.cookie)).status).toBe(401);
  });

  it("live-chat TC-164: luồng thứ 6 của một tài khoản đóng luồng cũ nhất bằng rotate", async () => {
    const k = await createCustomer();
    const streams: StreamHandle[] = [];
    for (let i = 0; i < 5; i++) streams.push(await stream(k.cookie));
    const other = await stream(w.KB.cookie);
    expect(hub.size()).toBe(6);
    streams.push(await stream(k.cookie));
    await streams[0]?.waitFor((e) => e.event === "rotate", 2000);
    await streams[0]?.waitEnd();
    expect(hub.clientsOf(k.user.id)).toHaveLength(5);
    expect(other.ended()).toBe(false);
  });

  it("live-chat TC-165: đủ maxTotal luồng → 503 SERVER_BUSY; đóng bớt thì mở lại được", async () => {
    hub.configure({ maxTotal: hub.size() + 3 });
    const a = await stream(w.KA.cookie);
    await stream(w.KB.cookie);
    await stream(w.NVA.cookie);
    const full = await openStream(url, w.QL.cookie);
    expect(full.status).toBe(503);
    expect(((await full.json()) as { error: { code: string } }).error.code).toBe("SERVER_BUSY");
    a.close();
    await a.waitEnd();
    await vi.waitFor(() => expect(hub.isFull()).toBe(false));
    expect((await stream(w.QL.cookie)).status).toBe(200);
  });

  it("live-chat TC-166: client ngắt kết nối → hub.size() về mức cũ, timer được xoá", async () => {
    const before = hub.size();
    const k = await createCustomer();
    const s = await stream(k.cookie);
    expect(hub.size()).toBe(before + 1);
    s.close();
    await vi.waitFor(() => expect(hub.size()).toBe(before));
  });

  it("live-chat TC-146: closeAll gửi rotate cho mọi luồng và server.close xong < 2 giây", async () => {
    const solo = await startServer();
    const s = await openStream(solo.url, w.KA.cookie);
    await s.waitFor((e) => e.event === "ready");
    const t0 = Date.now();
    hub.closeAll();
    await s.waitFor((e) => e.event === "rotate", 1000);
    await new Promise<void>((resolve) => solo.server.close(() => resolve()));
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(hub.size()).toBe(0);
  });
});

describe("live-chat SSE bắt kịp Last-Event-ID", () => {
  it("live-chat TC-157, TC-158, TC-159, TC-163: bù đúng tin trong phạm vi, theo id, không tin của người khác", async () => {
    const { k, id } = await openConv();
    const first = await sendAs(k.cookie, id, "mốc");
    const mark = first.body.data.id as number;
    const bodies = ["bù 1", "bù 2", "bù 3"];
    for (const t of bodies) await inboxSend(w.NVA.cookie, id, t);
    // tin của khách khác, cụm khác
    const kb = await createCustomer();
    await createConv(kb.cookie, w.B.id, { text: "tin cụm Bình Minh" });

    const s = await stream(k.cookie, { "Last-Event-ID": String(mark) });
    const ids = s.events.filter(isMessage).map((e) => Number(e.id));
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(textsOf(s)).toEqual(expect.arrayContaining(bodies));
    expect(textsOf(s)).not.toContain("tin cụm Bình Minh");
    // tin bù được gửi trước ready; ready resume ok
    const readyIdx = s.events.findIndex((e) => e.event === "ready");
    expect(s.events.slice(readyIdx + 1).filter(isMessage)).toHaveLength(0);
    expect((s.events[readyIdx]?.data as { resume: string }).resume).toBe("ok");

    // NV-A (không gán Bình Minh) không nhận tin Bình Minh; khách KB lấy mốc của khách khác không nhận tin đó
    const nva = await stream(w.NVA.cookie, { "Last-Event-ID": String(mark) });
    expect(textsOf(nva)).not.toContain("tin cụm Bình Minh");
    const kbStream = await stream(kb.cookie, { "Last-Event-ID": String(mark) });
    expect(textsOf(kbStream)).not.toContain("mốc");
    expect(textsOf(kbStream)).not.toContain("bù 1");
  });

  it("live-chat TC-160, TC-161: quá 200 tin hoặc mốc không còn → resync", async () => {
    const { k, id } = await openConv();
    const base = await prisma.chatMessage.findFirstOrThrow({ where: { conversationId: id } });
    await prisma.chatMessage.createMany({
      data: Array.from({ length: 205 }, (_, i) => ({
        conversationId: id,
        senderId: k.user.id,
        senderRole: "CUSTOMER" as const,
        body: `nhiều ${i}`,
      })),
    });
    const many = await stream(k.cookie, { "Last-Event-ID": String(base.id) });
    expect((many.events.find((e) => e.event === "ready")?.data as { resume: string }).resume).toBe(
      "resync",
    );
    const gone = await stream(k.cookie, { "Last-Event-ID": "2000000000" });
    expect((gone.events.find((e) => e.event === "ready")?.data as { resume: string }).resume).toBe(
      "resync",
    );
  });

  it("live-chat TC-162: Last-Event-ID sai định dạng → không 500, luồng vẫn mở, coi như không có", async () => {
    const k = await createCustomer();
    for (const value of ["abc", "0", "-5", "1.5", "99999999999", ""]) {
      const s = await stream(k.cookie, { "Last-Event-ID": value });
      expect(s.status, value).toBe(200);
      expect((s.events.find((e) => e.event === "ready")?.data as { resume: string }).resume).toBe(
        "ok",
      );
      s.close();
    }
  });
});

describe("live-chat SSE query lastEventId (2026-11-30)", () => {
  it("query hoạt động như header; header ưu tiên; query sai bị bỏ qua; không lọt phạm vi", async () => {
    const { k, id } = await openConv();
    const first = (await sendAs(k.cookie, id, "mốc q")).body.data.id as number;
    await inboxSend(w.NVA.cookie, id, "bù q");
    const later = (await sendAs(k.cookie, id, "mốc sau")).body.data.id as number;
    const kb = await createCustomer();
    await createConv(kb.cookie, w.B.id, { text: "tin Bình Minh q" });

    const viaQuery = await stream(k.cookie, {}, `?lastEventId=${first}`);
    expect(textsOf(viaQuery)).toEqual(expect.arrayContaining(["bù q", "mốc sau"]));
    // header ưu tiên: mốc header = tin cuối, query = tin đầu → vẫn gửi bù theo cả hai cửa sổ 5s nên
    // kiểm bằng mốc không tồn tại ở header → resync
    const headerWins = await stream(
      k.cookie,
      { "Last-Event-ID": "2000000000" },
      `?lastEventId=${first}`,
    );
    expect(
      (headerWins.events.find((e) => e.event === "ready")?.data as { resume: string }).resume,
    ).toBe("resync");
    for (const bad of ["abc", "0", "-5", "1.5", "99999999999", "", "1&lastEventId=2"]) {
      const s = await stream(k.cookie, {}, `?lastEventId=${bad}`);
      expect(s.status, bad).toBe(200);
      expect((s.events.find((e) => e.event === "ready")?.data as { resume: string }).resume).toBe(
        "ok",
      );
      expect(s.events.filter(isMessage), bad).toHaveLength(0);
      s.close();
    }
    // Không lọt phạm vi: NV-A không nhận tin cụm Bình Minh; khách khác không nhận tin của cuộc này
    const nva = await stream(w.NVA.cookie, {}, `?lastEventId=${first}`);
    expect(textsOf(nva)).not.toContain("tin Bình Minh q");
    const other = await stream(kb.cookie, {}, `?lastEventId=${later}`);
    expect(textsOf(other)).not.toContain("mốc sau");
  });
});
