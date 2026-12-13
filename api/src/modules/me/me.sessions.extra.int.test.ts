import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { SessionRevokeReason } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { DEMO_MAX_ACTIVE_SESSIONS, newSessionCode } from "../../lib/sessions/sessions";
import { runSessionMaintenance } from "../../lib/sessions/sessions.maintenance";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { TEST_PASSWORD, ensureTestDatabase, uniqueEmail } from "../../../test/db";
import { sessionCookieOf } from "../../../test/meFixtures";
import { createTestSession, sessionWithCookie } from "../../../test/sessionFixtures";
import { openStream, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { sessionKeyOf } from "../chat/chat.shared";
import { createSessionRevokeLimiter } from "./me.rateLimit";
import { createMeRouter } from "./me.routes";

// account-tabs: bổ sung cho me.sessions.int.test.ts – TC-947, 951, 955, 962, 965, 966, 969.
// Chế độ demo bật bằng cách thay env.DEMO_READONLY_EMAILS (mock), giống demoAccount.int.test.ts.
const { DEMO_EMAIL } = vi.hoisted(() => ({
  DEMO_EMAIL: `test-demo-sessions-${Math.random().toString(36).slice(2, 10)}@test.local`,
}));
vi.mock("../../config/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../config/env")>();
  return { ...original, env: { ...original.env, DEMO_READONLY_EMAILS: [DEMO_EMAIL] } };
});

const DAY = 86_400_000;
const fresh = async () => {
  const c = await createCustomer();
  await prisma.session.deleteMany({ where: { userId: c.user.id } });
  return c;
};
const demoUser = async () => {
  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } }); // email demo là duy nhất
  const c = await fresh();
  const user = await prisma.user.update({ where: { id: c.user.id }, data: { email: DEMO_EMAIL } });
  return { ...c, user };
};
const login = (email: string, cookie?: string) => {
  const r = request(app).post("/api/auth/login");
  if (cookie) r.set("Cookie", cookie);
  return r.send({ email, password: TEST_PASSWORD });
};
const del = (path: string, cookie: string, target: express.Express = app) =>
  request(target).delete(path).set("Cookie", cookie);
const activeCount = (userId: number) =>
  prisma.session.count({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } } });

beforeAll(async () => {
  await ensureTestDatabase();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
    await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-955: đăng ký kèm cookie phiên đang đăng nhập", () => {
  it("phiên cũ bị thu hồi (LOGOUT), tài khoản mới có đúng 1 phiên, cookie cũ 401", async () => {
    const { user } = await fresh();
    const old = await sessionWithCookie(user);
    const email = uniqueEmail("regcookie");
    const res = await request(app).post("/api/auth/register").set("Cookie", old.cookie).send({
      name: "Khách mới",
      email,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
      phone: "0912345679",
    });
    expect(res.status).toBe(201);
    const row = await prisma.session.findUniqueOrThrow({ where: { id: old.sid } });
    expect(row.revokedAt).not.toBeNull();
    expect(row.revokeReason).toBe(SessionRevokeReason.LOGOUT);
    const created = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await activeCount(created.id)).toBe(1);
    const me = await request(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookieOf(res) ?? "");
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(email);
    expect((await request(app).get("/api/auth/me").set("Cookie", old.cookie)).status).toBe(401);
  });
});

describe("TC-962 / TC-951: tài khoản trong DEMO_READONLY_EMAILS", () => {
  it("TC-962: đăng nhập 12 lần qua /login → 12 phiên (không bị trần 10); vượt trần riêng 200 thì đẩy cũ nhất", async () => {
    const { user } = await demoUser();
    for (let i = 0; i < 12; i++) expect((await login(user.email)).status).toBe(200);
    expect(await activeCount(user.id)).toBe(12);
    expect(
      await prisma.session.count({
        where: { userId: user.id, revokeReason: SessionRevokeReason.LIMIT },
      }),
    ).toBe(0);

    // Đủ 200 phiên (cũ hơn các phiên vừa tạo) rồi đăng nhập thêm → vẫn 200, phiên cũ nhất bị LIMIT
    const oldest = new Date(Date.now() - 3_600_000);
    await prisma.session.createMany({
      data: Array.from({ length: DEMO_MAX_ACTIVE_SESSIONS - 12 }, (_, i) => ({
        id: newSessionCode(),
        publicId: newSessionCode(),
        userId: user.id,
        lastSeenAt: new Date(oldest.getTime() + i),
        expiresAt: new Date(Date.now() + 7 * DAY),
      })),
    });
    expect(await activeCount(user.id)).toBe(DEMO_MAX_ACTIVE_SESSIONS);
    expect((await login(user.email)).status).toBe(200);
    expect(await activeCount(user.id)).toBe(DEMO_MAX_ACTIVE_SESSIONS);
    expect(
      await prisma.session.count({
        where: { userId: user.id, revokeReason: SessionRevokeReason.LIMIT },
      }),
    ).toBe(1);
  }, 60_000);

  it("đối chứng: tài khoản thường đăng nhập 12 lần qua /login chỉ còn 10 phiên", async () => {
    const { user } = await fresh();
    for (let i = 0; i < 12; i++) expect((await login(user.email)).status).toBe(200);
    expect(await activeCount(user.id)).toBe(10);
  });

  it("TC-951: demo POST /api/auth/logout → 204 và phiên bị thu hồi (LOGOUT)", async () => {
    const { user } = await demoUser();
    const me = await sessionWithCookie(user);
    const other = await sessionWithCookie(user);
    const res = await request(app).post("/api/auth/logout").set("Cookie", me.cookie);
    expect(res.status).toBe(204);
    const row = await prisma.session.findUniqueOrThrow({ where: { id: me.sid } });
    expect(row.revokeReason).toBe(SessionRevokeReason.LOGOUT);
    // phiên khác của tài khoản dùng chung không bị đụng tới
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: other.sid } })).revokedAt,
    ).toBeNull();
    expect((await request(app).get("/api/auth/me").set("Cookie", me.cookie)).status).toBe(401);
  });
});

describe("TC-947: thu hồi phiên sau khi job dọn đã xoá dòng", () => {
  it("phiên đã thu hồi quá 30 ngày bị job xoá → DELETE lại 404 SESSION_NOT_FOUND; trong 30 ngày vẫn 204", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const old = await createTestSession(user.id);
    const recent = await createTestSession(user.id);
    await prisma.session.update({
      where: { id: old.sid },
      data: { revokedAt: new Date(Date.now() - 31 * DAY), revokeReason: "USER_REVOKED" },
    });
    await prisma.session.update({
      where: { id: recent.sid },
      data: { revokedAt: new Date(Date.now() - 29 * DAY), revokeReason: "USER_REVOKED" },
    });
    expect((await del(`/api/me/sessions/${old.publicId}`, me.cookie)).status).toBe(204);
    await runSessionMaintenance();
    const gone = await del(`/api/me/sessions/${old.publicId}`, me.cookie);
    expect(gone.status).toBe(404);
    expect(gone.body.error.code).toBe("SESSION_NOT_FOUND");
    expect((await del(`/api/me/sessions/${recent.publicId}`, me.cookie)).status).toBe(204);
  });

  it("phiên đã hết hạn của chính mình: thu hồi trả 204", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const expired = await createTestSession(user.id, { expiresAt: new Date(Date.now() - 1000) });
    expect((await del(`/api/me/sessions/${expired.publicId}`, me.cookie)).status).toBe(204);
  });
});

describe("TC-965: bộ đếm session-revoke dùng chung cho từng phiên và hàng loạt", () => {
  it("20 thao tác trộn (10 từng phiên + 10 hàng loạt), lần 21 → 429; chung một bộ đếm theo tài khoản", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const a = express();
    a.use(cookieParser());
    a.use("/api/me", createMeRouter({ sessionRevokeLimiter: createSessionRevokeLimiter(20) }));
    a.use(errorHandler);
    const statuses: number[] = [];
    for (let i = 0; i < 20; i++) {
      const path = i % 2 === 0 ? `/api/me/sessions/${"C".repeat(22)}` : "/api/me/sessions";
      statuses.push((await del(path, me.cookie, a)).status);
    }
    expect(statuses.filter((s) => s === 429)).toHaveLength(0);
    const over = await del("/api/me/sessions", me.cookie, a);
    expect(over.status).toBe(429);
    expect(over.body.error).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
    });
    // Người khác không bị ảnh hưởng (bộ đếm theo user)
    const { user: other } = await fresh();
    const o = await sessionWithCookie(other);
    expect((await del("/api/me/sessions", o.cookie, a)).status).toBe(200);
  });
});

describe("TC-966: job dọn xoá theo lô", () => {
  it("hơn 1000 dòng quá hạn (cả hết hạn lẫn thu hồi) bị xoá hết qua nhiều lô; giữ dòng mới và dòng sống", async () => {
    const { user } = await fresh();
    const old = (n: number) => new Date(Date.now() - n * DAY);
    const mk = (extra: object) => ({
      id: newSessionCode(),
      publicId: newSessionCode(),
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * DAY),
      ...extra,
    });
    const expired = Array.from({ length: 1100 }, () => mk({ expiresAt: old(31) }));
    const revoked = Array.from({ length: 1100 }, () =>
      mk({ revokedAt: old(31), revokeReason: "USER_REVOKED" }),
    );
    const recent = mk({ expiresAt: old(29) });
    const alive = mk({});
    await prisma.session.createMany({ data: [...expired, ...revoked, recent, alive] });
    const deleted = await runSessionMaintenance();
    expect(deleted).toBeGreaterThanOrEqual(2200);
    const left = (await prisma.session.findMany({ where: { userId: user.id } })).map((r) => r.id);
    expect(left.sort()).toEqual([recent.id, alive.id].sort());
  }, 60_000);
});

describe("TC-969: khoá phiên của SSE theo sid", () => {
  it("sessionKeyOf lấy sid của cookie, không băm JWT", async () => {
    expect(sessionKeyOf({ user: { sessionId: "abc" } } as never)).toBe("abc");
    expect(sessionKeyOf({} as never)).toBeUndefined();
  });

  it("thu hồi phiên → luồng cũ đóng; mở lại bằng cookie đó → 401", async () => {
    const { server, url } = await startServer();
    try {
      const { user } = await fresh();
      const me = await sessionWithCookie(user);
      const target = await sessionWithCookie(user);
      const s = await openStream(url, target.cookie);
      expect(s.status).toBe(200);
      expect((await del(`/api/me/sessions/${target.publicId}`, me.cookie)).status).toBe(204);
      await s.waitFor((e) => e.event === "session-expired", 2000);
      await s.waitEnd();
      const again = await openStream(url, target.cookie);
      expect(again.status).toBe(401);
      again.close();
      s.close();
      // phiên còn lại vẫn mở được luồng
      const ok = await openStream(url, me.cookie);
      expect(ok.status).toBe(200);
      ok.close();
    } finally {
      await stopServer(server);
    }
  });
});

describe("M-1: cookie cũ (tv lỗi thời) không thu hồi được phiên hiện tại", () => {
  const changePassword = async (cookie: string) => {
    const res = await request(app)
      .post("/api/me/password")
      .set("Cookie", cookie)
      .send({
        currentPassword: TEST_PASSWORD,
        newPassword: `${TEST_PASSWORD}9`,
        confirmPassword: `${TEST_PASSWORD}9`,
      });
    expect(res.status).toBe(204);
    return sessionCookieOf(res) ?? "";
  };

  it("đổi mật khẩu rồi logout bằng cookie cũ → 204 nhưng cookie mới vẫn 200", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const renewed = await changePassword(me.cookie);
    expect((await request(app).post("/api/auth/logout").set("Cookie", me.cookie)).status).toBe(204);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: me.sid } })).revokedAt,
    ).toBeNull();
    expect((await request(app).get("/api/auth/me").set("Cookie", renewed)).status).toBe(200);
  });

  it("đổi mật khẩu rồi đăng nhập kèm cookie cũ → 200, phiên hiện tại không bị thu hồi", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const renewed = await changePassword(me.cookie);
    const res = await request(app)
      .post("/api/auth/login")
      .set("Cookie", me.cookie)
      .send({ email: user.email, password: `${TEST_PASSWORD}9` });
    expect(res.status).toBe(200);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: me.sid } })).revokedAt,
    ).toBeNull();
    expect((await request(app).get("/api/auth/me").set("Cookie", renewed)).status).toBe(200);
  });
});

describe("L-2: đăng nhập chéo cookie song song không deadlock", () => {
  it("A đăng nhập kèm cookie của B và B kèm cookie của A cùng lúc → luôn 200", async () => {
    for (let round = 0; round < 5; round++) {
      const a = await fresh();
      const b = await fresh();
      const ca = await sessionWithCookie(a.user);
      const cb = await sessionWithCookie(b.user);
      const [ra, rb] = await Promise.all([
        login(a.user.email, cb.cookie),
        login(b.user.email, ca.cookie),
      ]);
      expect([ra.status, rb.status]).toEqual([200, 200]);
      // cookie đã ký hợp lệ của tài khoản khác vẫn thu hồi được phiên đó (PM 2026-12-13)
      for (const sid of [ca.sid, cb.sid]) {
        expect(
          (await prisma.session.findUniqueOrThrow({ where: { id: sid } })).revokedAt,
        ).not.toBeNull();
      }
    }
  }, 60_000);
});

describe("T-2: lỗi khi thu hồi phiên cũ của tài khoản khác không làm hỏng đăng nhập", () => {
  it("câu UPDATE sau commit lỗi → đăng nhập vẫn 200, cookie mới được đặt", async () => {
    const a = await fresh();
    const b = await fresh();
    const cb = await sessionWithCookie(b.user);
    const original = prisma.$executeRaw.bind(prisma);
    // Chỉ câu thu hồi ngoài transaction (không có "revoke_reason = 'LIMIT'" / user_id) bị lỗi
    const spy = vi.spyOn(prisma, "$executeRaw").mockImplementation(((
      query: TemplateStringsArray,
      ...values: unknown[]
    ) => {
      if (query.join("?").includes("WHERE id = ? AND revoked_at IS NULL")) {
        return Promise.reject(new Error("mất kết nối"));
      }
      return original(query, ...values);
    }) as typeof prisma.$executeRaw);
    try {
      const res = await login(a.user.email, cb.cookie);
      expect(res.status).toBe(200);
      expect(sessionCookieOf(res)).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
    // phiên của B chưa bị thu hồi (câu lỗi), phiên mới dùng được
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: cb.sid } })).revokedAt,
    ).toBeNull();
  });
});
