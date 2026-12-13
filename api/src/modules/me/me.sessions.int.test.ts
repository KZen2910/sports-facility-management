import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role, SessionRevokeReason } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { DEMO_MAX_ACTIVE_SESSIONS, createSession } from "../../lib/sessions/sessions";
import { runSessionMaintenance } from "../../lib/sessions/sessions.maintenance";
import { errorHandler } from "../../middlewares/errorHandler";
import {
  bookingBody,
  clusterA,
  createCustomer,
  postBookingBody,
} from "../../../test/bookingFixtures";
import { TEST_PASSWORD, ensureTestDatabase, uniqueEmail } from "../../../test/db";
import { clearsCookie, sessionCookieOf } from "../../../test/meFixtures";
import {
  createTestSession,
  sessionCookieFor,
  sessionWithCookie,
} from "../../../test/sessionFixtures";
import { type StreamHandle, openStream, startServer, stopServer } from "../../../test/sse";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createSessionRevokeLimiter } from "./me.rateLimit";
import { createMeRouter } from "./me.routes";

// account-tabs: bảng phiên đăng nhập (ADR-0030), TC-934..TC-972. Cần MySQL test. Dùng giờ thật
// (câu SQL dùng UTC_TIMESTAMP của DB nên không giả Date).

const fresh = async (data: Parameters<typeof createCustomer>[0] = {}) => {
  const c = await createCustomer(data);
  await prisma.session.deleteMany({ where: { userId: c.user.id } });
  return c;
};
const EXPIRED_CODE = "SESSION_EXPIRED";
const get = (path: string, cookie?: string) => {
  const r = request(app).get(path);
  if (cookie) r.set("Cookie", cookie);
  return r;
};
const del = (path: string, cookie?: string) => {
  const r = request(app).delete(path);
  if (cookie) r.set("Cookie", cookie);
  return r;
};
const login = (email: string, cookie?: string, ua?: string) => {
  const r = request(app).post("/api/auth/login");
  if (cookie) r.set("Cookie", cookie);
  if (ua) r.set("User-Agent", ua);
  return r.send({ email, password: TEST_PASSWORD });
};
const list = (cookie: string) => get("/api/me/sessions", cookie);
const rowsOf = (userId: number) =>
  prisma.session.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
const active = (userId: number) =>
  prisma.session.count({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } } });
const sidOf = (cookie: string): string => {
  const token = cookie.slice("access_token=".length);
  const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as {
    sid: string;
  };
  return payload.sid;
};
const dateIn = (days: number): string => {
  const d = new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000);
  return d.toISOString().slice(0, 10);
};
const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

beforeAll(async () => {
  await ensureTestDatabase();
});

afterAll(async () => {
  await cleanupVenueData();
  await prisma.$disconnect();
});

describe("đăng nhập / đăng ký tạo phiên (TC-934..TC-938)", () => {
  it("login tạo 1 dòng sessions có trình duyệt, hệ điều hành, IP rút gọn; cookie có sid", async () => {
    const { user } = await fresh();
    const res = await login(user.email, undefined, CHROME);
    expect(res.status).toBe(200);
    const cookie = sessionCookieOf(res) ?? "";
    const rows = await rowsOf(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ browser: "Chrome", os: "Windows", revokedAt: null });
    expect(rows[0]?.id).toBe(sidOf(cookie));
    expect(rows[0]?.publicId).not.toBe(rows[0]?.id);
    expect(rows[0]?.ipPrefix === null || /^[\w.:/]+$/.test(rows[0]?.ipPrefix ?? "")).toBe(true);
  });

  it("đăng ký tạo phiên và đăng nhập luôn", async () => {
    const email = uniqueEmail("reg");
    const res = await request(app).post("/api/auth/register").send({
      name: "Khách mới",
      email,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
      phone: "0912345678",
    });
    expect(res.status).toBe(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await rowsOf(user.id)).toHaveLength(1);
    expect((await get("/api/auth/me", sessionCookieOf(res))).status).toBe(200);
  });

  it("cookie thiếu sid hoặc thiếu tv → 401 SESSION_EXPIRED (đăng nhập lại một lần sau deploy)", async () => {
    const { user } = await fresh();
    const jwt = (await import("jsonwebtoken")).default;
    const secret = process.env["JWT_SECRET"] ?? "";
    for (const claims of [{ role: "CUSTOMER" }, { role: "CUSTOMER", tv: 0 }]) {
      const token = jwt.sign(claims, secret, {
        subject: String(user.id),
        algorithm: "HS256",
        expiresIn: "1h",
      });
      const res = await get("/api/auth/me", `access_token=${token}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe(EXPIRED_CODE);
      expect(clearsCookie(res)).toBe(true);
    }
  });

  it("sid lạ (không có dòng) → 401; phiên hết hạn → 401", async () => {
    const { user } = await fresh();
    const ok = await sessionWithCookie(user);
    await prisma.session.update({
      where: { id: ok.sid },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await get("/api/auth/me", ok.cookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe(EXPIRED_CODE);
  });
});

describe("GET /api/me/sessions (TC-939..TC-945)", () => {
  it("cần đăng nhập; phiên hiện tại đứng đầu; không lộ sid, user_id, thông tin người khác", async () => {
    expect((await get("/api/me/sessions")).status).toBe(401);
    const { user } = await fresh();
    const other = await fresh();
    const first = await sessionWithCookie(user);
    await createTestSession(other.user.id);
    const second = await sessionWithCookie(user);
    const res = await list(second.cookie);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data.restricted).toBe(false);
    const items = res.body.data.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: second.publicId, current: true });
    expect(items[1]).toMatchObject({ id: first.publicId, current: false });
    expect(Object.keys(items[0] ?? {}).sort()).toEqual([
      "activeNow",
      "browser",
      "createdAt",
      "current",
      "id",
      "ipPrefix",
      "lastSeenAt",
      "os",
    ]);
    expect(JSON.stringify(res.body)).not.toContain(first.sid);
    expect(JSON.stringify(res.body)).not.toContain(second.sid);
  });

  it("bỏ phiên đã thu hồi và đã hết hạn; activeNow theo last_seen_at", async () => {
    const { user } = await fresh();
    const cur = await sessionWithCookie(user);
    const revoked = await createTestSession(user.id);
    const expired = await createTestSession(user.id, { expiresAt: new Date(Date.now() - 1000) });
    const stale = await createTestSession(user.id);
    await prisma.session.update({ where: { id: revoked.sid }, data: { revokedAt: new Date() } });
    await prisma.session.update({
      where: { id: stale.sid },
      data: { lastSeenAt: new Date(Date.now() - 3_600_000) },
    });
    const items = (await list(cur.cookie)).body.data.items as Array<{
      id: string;
      activeNow: boolean;
    }>;
    const ids = items.map((i) => i.id);
    expect(ids).toContain(cur.publicId);
    expect(ids).toContain(stale.publicId);
    expect(ids).not.toContain(revoked.publicId);
    expect(ids).not.toContain(expired.publicId);
    expect(items.find((i) => i.id === stale.publicId)?.activeNow).toBe(false);
    expect(items.find((i) => i.id === cur.publicId)?.activeNow).toBe(true);
  });
});

describe("DELETE /api/me/sessions/:id (TC-946..TC-953, QB-1)", () => {
  it("thu hồi phiên khác: 204, request kế tiếp của phiên đó 401 (cả GET và PATCH)", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const target = await sessionWithCookie(user);
    expect((await del(`/api/me/sessions/${target.publicId}`, me.cookie)).status).toBe(204);
    const row = await prisma.session.findUniqueOrThrow({ where: { id: target.sid } });
    expect(row.revokedAt).not.toBeNull();
    expect(row.revokeReason).toBe(SessionRevokeReason.USER_REVOKED);
    const g = await get("/api/auth/me", target.cookie);
    expect(g.status).toBe(401);
    expect(g.body.error.code).toBe(EXPIRED_CODE);
    const p = await request(app)
      .patch("/api/me")
      .set("Cookie", target.cookie)
      .send({ name: "Đổi tên" });
    expect(p.status).toBe(401);
    expect((await get("/api/auth/me", me.cookie)).status).toBe(200);
  });

  it("QB-1: thu hồi chính phiên hiện tại → 204, xoá cookie, request kế tiếp 401", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const res = await del(`/api/me/sessions/${me.publicId}`, me.cookie);
    expect(res.status).toBe(204);
    expect(clearsCookie(res)).toBe(true);
    expect((await get("/api/auth/me", me.cookie)).status).toBe(401);
  });

  it("phiên của người khác và phiên không tồn tại cho cùng 404 SESSION_NOT_FOUND; không thu hồi nhầm", async () => {
    const a = await fresh();
    const b = await fresh();
    const mine = await sessionWithCookie(a.user);
    const theirs = await createTestSession(b.user.id);
    const x = await del(`/api/me/sessions/${theirs.publicId}`, mine.cookie);
    const y = await del(`/api/me/sessions/${"A".repeat(22)}`, mine.cookie);
    expect(x.status).toBe(404);
    expect(y.status).toBe(404);
    expect(x.body).toEqual(y.body);
    expect(x.body.error.code).toBe("SESSION_NOT_FOUND");
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: theirs.sid } })).revokedAt,
    ).toBeNull();
  });

  it("id sai định dạng → 400; chưa đăng nhập → 401; gọi lại → 204 (idempotent)", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const target = await createTestSession(user.id);
    expect((await del("/api/me/sessions/abc", me.cookie)).status).toBe(400);
    expect((await del(`/api/me/sessions/${target.publicId}`)).status).toBe(401);
    expect((await del(`/api/me/sessions/${target.publicId}`, me.cookie)).status).toBe(204);
    expect((await del(`/api/me/sessions/${target.publicId}`, me.cookie)).status).toBe(204);
  });

  it("mỗi người dùng chỉ 20 lần / 15 phút: lần 21 → 429 (router riêng)", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const a = express();
    a.use(cookieParser());
    a.use("/api/me", createMeRouter({ sessionRevokeLimiter: createSessionRevokeLimiter(20) }));
    a.use(errorHandler);
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      statuses.push(
        (
          await request(a)
            .delete(`/api/me/sessions/${"B".repeat(22)}`)
            .set("Cookie", me.cookie)
        ).status,
      );
    }
    expect(statuses.slice(0, 20).every((s) => s === 404)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});

describe("DELETE /api/me/sessions – thu hồi các phiên khác (TC-954..TC-955)", () => {
  it("giữ phiên hiện tại, thu hồi phần còn lại, trả số phiên; token MCP vẫn dùng được", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const others = [await sessionWithCookie(user), await sessionWithCookie(user)];
    const mcp = await prisma.mcpToken
      .create({
        data: {
          userId: user.id,
          name: "token thử",
          tokenHash: `${Date.now()}${Math.random().toString(16).slice(2)}`
            .padEnd(64, "0")
            .slice(0, 64),
          tokenPrefix: "sfm_pat_",
          last4: "abcd",
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      })
      .catch(() => null);
    const res = await del("/api/me/sessions", me.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { revoked: 2 } });
    expect((await get("/api/auth/me", me.cookie)).status).toBe(200);
    for (const o of others) expect((await get("/api/auth/me", o.cookie)).status).toBe(401);
    if (mcp) {
      const after = await prisma.mcpToken.findUniqueOrThrow({ where: { id: mcp.id } });
      expect(after.revokedAt).toBeNull();
    }
    expect((await del("/api/me/sessions")).status).toBe(401);
  });
});

describe("đăng xuất (TC-956..TC-958)", () => {
  it("cookie hợp lệ: thu hồi phiên, 204, xoá cookie; cookie giả / hết hạn / không có vẫn 204", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const keep = await sessionWithCookie(user);
    const res = await request(app).post("/api/auth/logout").set("Cookie", me.cookie);
    expect(res.status).toBe(204);
    expect(clearsCookie(res)).toBe(true);
    expect((await prisma.session.findUniqueOrThrow({ where: { id: me.sid } })).revokeReason).toBe(
      SessionRevokeReason.LOGOUT,
    );
    expect((await get("/api/auth/me", keep.cookie)).status).toBe(200);
    for (const cookie of ["access_token=abc.def.ghi", undefined]) {
      const r = request(app).post("/api/auth/logout");
      if (cookie) r.set("Cookie", cookie);
      expect((await r).status).toBe(204);
    }
    const forged = `${keep.cookie.slice(0, -3)}xyz`;
    expect((await request(app).post("/api/auth/logout").set("Cookie", forged)).status).toBe(204);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: keep.sid } })).revokedAt,
    ).toBeNull();
  });
});

describe("đăng nhập khi trình duyệt đã có cookie phiên (AC-07.4b, TC-959..TC-961)", () => {
  it("cùng tài khoản: phiên cũ bị thu hồi, phiên mới sống", async () => {
    const { user } = await fresh();
    const old = await sessionWithCookie(user);
    const res = await login(user.email, old.cookie);
    expect(res.status).toBe(200);
    expect((await get("/api/auth/me", old.cookie)).status).toBe(401);
    expect((await get("/api/auth/me", sessionCookieOf(res))).status).toBe(200);
  });

  it("khác tài khoản: phiên của tài khoản trước trong cookie bị thu hồi", async () => {
    const a = await fresh();
    const b = await fresh();
    const sa = await sessionWithCookie(a.user);
    const res = await login(b.user.email, sa.cookie);
    expect(res.status).toBe(200);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: sa.sid } })).revokedAt,
    ).not.toBeNull();
    expect(await active(b.user.id)).toBe(1);
  });

  it("cookie rác / hết hạn / giả: đăng nhập vẫn thành công, không thu hồi gì", async () => {
    const { user } = await fresh();
    const other = await fresh();
    const victim = await sessionWithCookie(other.user);
    for (const cookie of ["access_token=rac", `${victim.cookie.slice(0, -3)}xyz`]) {
      expect((await login(user.email, cookie)).status).toBe(200);
    }
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: victim.sid } })).revokedAt,
    ).toBeNull();
  });
});

describe("đổi mật khẩu và quản trị (TC-962..TC-965)", () => {
  it("đổi mật khẩu: giữ phiên hiện tại (cookie mới cùng sid), phiên khác 401", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const other = await sessionWithCookie(user);
    const res = await request(app)
      .post("/api/me/password")
      .set("Cookie", me.cookie)
      .send({
        currentPassword: TEST_PASSWORD,
        newPassword: `${TEST_PASSWORD}9`,
        confirmPassword: `${TEST_PASSWORD}9`,
      });
    expect(res.status).toBe(204);
    const renewed = sessionCookieOf(res) ?? "";
    expect(sidOf(renewed)).toBe(me.sid);
    expect((await get("/api/auth/me", renewed)).status).toBe(200);
    expect((await get("/api/auth/me", other.cookie)).status).toBe(401);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: other.sid } })).revokeReason,
    ).toBe(SessionRevokeReason.PASSWORD_CHANGED);
  });

  it("Quản lý đặt lại mật khẩu / ngừng nhân viên → mọi phiên của họ bị thu hồi lý do ADMIN", async () => {
    const admin = await fresh({ role: Role.ADMIN });
    const ac = await sessionCookieFor(admin.user);
    const staff = await fresh({ role: Role.STAFF });
    const s1 = await sessionWithCookie(staff.user);
    const reset = await request(app)
      .post(`/api/admin/staff/${staff.user.id}/reset-password`)
      .set("Cookie", ac);
    expect(reset.status).toBe(200);
    expect((await prisma.session.findUniqueOrThrow({ where: { id: s1.sid } })).revokeReason).toBe(
      SessionRevokeReason.ADMIN,
    );
    const s2 = await sessionWithCookie({ ...staff.user, tokenVersion: 1 });
    const off = await request(app)
      .patch(`/api/admin/staff/${staff.user.id}/status`)
      .set("Cookie", ac)
      .send({ isActive: false });
    expect(off.status).toBe(200);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: s2.sid } })).revokedAt,
    ).not.toBeNull();
  });
});

describe("trần 10 phiên (TC-966..TC-968)", () => {
  it("phiên thứ 11 đẩy phiên có last_seen_at cũ nhất ra với lý do LIMIT", async () => {
    const { user } = await fresh();
    const made: string[] = [];
    for (let i = 0; i < 10; i++) {
      const s = await createTestSession(user.id);
      made.push(s.sid);
      await prisma.session.update({
        where: { id: s.sid },
        data: { lastSeenAt: new Date(Date.now() - (10 - i) * 60_000) },
      });
    }
    expect((await login(user.email)).status).toBe(200);
    expect(await active(user.id)).toBe(10);
    const oldest = await prisma.session.findUniqueOrThrow({ where: { id: made[0] ?? "" } });
    expect(oldest.revokeReason).toBe(SessionRevokeReason.LIMIT);
  });

  it("12 đăng nhập song song → đúng 10 phiên còn sống, không lỗi 500", async () => {
    const { user } = await fresh();
    const results = await Promise.all(Array.from({ length: 12 }, () => login(user.email)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await active(user.id)).toBe(10);
  });

  it("tài khoản demo (trần riêng 200) không bị đẩy phiên ở mức 12", async () => {
    const { user } = await fresh();
    for (let i = 0; i < 12; i++) {
      await createSession(
        user.id,
        { browser: null, os: null, ipPrefix: null },
        { maxActive: DEMO_MAX_ACTIVE_SESSIONS },
      );
    }
    expect(await active(user.id)).toBe(12);
  });
});

describe("tài khoản demo (TC-969..TC-970)", () => {
  const demoApp = (email: string, limiter?: express.RequestHandler) => {
    const a = express();
    a.use(cookieParser());
    a.use(
      "/api/me",
      createMeRouter({
        demoReadonlyEmails: [email],
        ...(limiter ? { sessionRevokeLimiter: limiter } : {}),
      }),
    );
    a.use(errorHandler);
    return a;
  };

  it("danh sách chỉ có phiên hiện tại (restricted); thu hồi bị chặn 403 DEMO_ACCOUNT_READONLY", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const other = await sessionWithCookie(user);
    const a = demoApp(user.email);
    const l = await request(a).get("/api/me/sessions").set("Cookie", me.cookie);
    expect(l.status).toBe(200);
    expect(l.body.data.restricted).toBe(true);
    expect(l.body.data.items).toHaveLength(1);
    expect(l.body.data.items[0].id).toBe(me.publicId);
    const d = await request(a)
      .delete(`/api/me/sessions/${other.publicId}`)
      .set("Cookie", me.cookie);
    expect(d.status).toBe(403);
    expect(d.body.error.code).toBe("DEMO_ACCOUNT_READONLY");
    const all = await request(a).delete("/api/me/sessions").set("Cookie", me.cookie);
    expect(all.status).toBe(403);
    expect(
      (await prisma.session.findUniqueOrThrow({ where: { id: other.sid } })).revokedAt,
    ).toBeNull();
  });
});

describe("tài khoản demo – không tốn lượt rate limit (TC-964)", () => {
  it("thu hồi bị chặn 403 trước limiter: 25 lần liên tiếp vẫn 403, không 429", async () => {
    const { user } = await fresh();
    const me = await sessionWithCookie(user);
    const a = express();
    a.use(cookieParser());
    a.use(
      "/api/me",
      createMeRouter({
        demoReadonlyEmails: [user.email],
        sessionRevokeLimiter: createSessionRevokeLimiter(2),
      }),
    );
    a.use(errorHandler);
    for (let i = 0; i < 25; i++) {
      const r = await request(a)
        .delete(`/api/me/sessions/${"C".repeat(22)}`)
        .set("Cookie", me.cookie);
      expect(r.status).toBe(403);
    }
  });
});

describe("last_seen_at và hiệu năng requireAuth (TC-971)", () => {
  it("chỉ cập nhật khi cũ hơn 5 phút và tối đa một lần", async () => {
    const { user } = await fresh();
    const s = await sessionWithCookie(user);
    const t0 = (await prisma.session.findUniqueOrThrow({ where: { id: s.sid } })).lastSeenAt;
    await get("/api/auth/me", s.cookie);
    await new Promise((r) => setTimeout(r, 150));
    expect((await prisma.session.findUniqueOrThrow({ where: { id: s.sid } })).lastSeenAt).toEqual(
      t0,
    );
    const old = new Date(Date.now() - 10 * 60_000);
    await prisma.session.update({ where: { id: s.sid }, data: { lastSeenAt: old } });
    await Promise.all([1, 2, 3].map(() => get("/api/auth/me", s.cookie)));
    await new Promise((r) => setTimeout(r, 300));
    const after = (await prisma.session.findUniqueOrThrow({ where: { id: s.sid } })).lastSeenAt;
    expect(after.getTime()).toBeGreaterThan(old.getTime() + 5 * 60_000);
  });
});

describe("dọn dẹp định kỳ (TC-972)", () => {
  it("xoá dòng hết hạn / thu hồi quá 30 ngày, giữ dòng mới hơn và dòng đang sống", async () => {
    const { user } = await fresh();
    const day = 86_400_000;
    const oldExpired = await createTestSession(user.id, {
      expiresAt: new Date(Date.now() - 31 * day),
    });
    const recentExpired = await createTestSession(user.id, {
      expiresAt: new Date(Date.now() - 29 * day),
    });
    const oldRevoked = await createTestSession(user.id);
    await prisma.session.update({
      where: { id: oldRevoked.sid },
      data: { revokedAt: new Date(Date.now() - 31 * day) },
    });
    const alive = await createTestSession(user.id);
    await runSessionMaintenance();
    const left = (await rowsOf(user.id)).map((r) => r.id);
    expect(left).not.toContain(oldExpired.sid);
    expect(left).not.toContain(oldRevoked.sid);
    expect(left).toContain(recentExpired.sid);
    expect(left).toContain(alive.sid);
  });
});

describe("SSE đóng khi thu hồi (TC-973)", () => {
  it("thu hồi phiên từ máy khác → luồng của phiên đó nhận session-expired và kết thúc", async () => {
    const { server, url } = await startServer();
    const streams: StreamHandle[] = [];
    try {
      const { user } = await fresh();
      const me = await sessionWithCookie(user);
      const target = await sessionWithCookie(user);
      const s = await openStream(url, target.cookie);
      streams.push(s);
      const keep = await openStream(url, me.cookie);
      streams.push(keep);
      expect((await del(`/api/me/sessions/${target.publicId}`, me.cookie)).status).toBe(204);
      await s.waitFor((e) => e.event === "session-expired", 2000);
      await s.waitEnd();
      await keep.expectNone((e) => e.event === "session-expired", 300);
    } finally {
      for (const s of streams) s.close();
      await stopServer(server);
    }
  });
});

describe("đồng thời (TC-902, TC-974)", () => {
  it("đặt sân ‖ đăng nhập ‖ thu hồi phiên khác ‖ đổi mật khẩu × 10 vòng: không deadlock, không 500", async () => {
    const a = await clusterA();
    for (let round = 0; round < 10; round++) {
      const { user } = await fresh();
      const me = await sessionWithCookie(user);
      await createTestSession(user.id);
      const results = await Promise.all([
        postBookingBody(
          me.cookie,
          bookingBody(
            a.s1.id,
            dateIn(2 + (round % 10)),
            `${String(6 + (round % 12)).padStart(2, "0")}:00`,
          ),
        ),
        login(user.email),
        del("/api/me/sessions", me.cookie),
        request(app)
          .post("/api/me/password")
          .set("Cookie", me.cookie)
          .send({
            currentPassword: TEST_PASSWORD,
            newPassword: `${TEST_PASSWORD}${round}`,
            confirmPassword: `${TEST_PASSWORD}${round}`,
          }),
      ]);
      for (const r of results) expect(r.status).toBeLessThan(500);
    }
  }, 120_000);

  it("hai phiên của cùng một người đặt song song cùng giờ → đúng 1 thành công, 1 × 409", async () => {
    const a = await clusterA();
    const { user } = await fresh();
    const c1 = await sessionCookieFor(user);
    const c2 = await sessionCookieFor(user);
    const body = bookingBody(a.s1.id, dateIn(4), "19:00");
    const res = await Promise.all([postBookingBody(c1, body), postBookingBody(c2, body)]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});
