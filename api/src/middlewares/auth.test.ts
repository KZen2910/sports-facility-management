import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "../generated/prisma/enums";
import { signAccessToken } from "../modules/auth/auth.token";
import { claimsFromToken, requireAuth, requireRole } from "./auth";
import { errorHandler } from "./errorHandler";

// Test requireAuth / requireRole trên app Express giả, Prisma giả (không cần DB).
// TC-081..088, TC-092, TC-105, TC-106, TC-113; account-tabs TC-936..938 (claim `sid`, ADR-0030).
// Trường hợp dùng DB thật nằm ở auth.int.test.ts và lib/sessions/sessions.int.test.ts.

// `$queryRaw` (một câu sessions JOIN users) trả dòng theo mã phiên `sid` (tham số đầu của câu)
type SessionRow = {
  userId: number;
  expiresAt: Date;
  revokedAt: Date | null;
  lastSeenAt: Date;
  role: Role;
  isActive: boolean;
  tokenVersion: number;
};
const db = vi.hoisted(() => ({ $queryRaw: vi.fn(), $executeRaw: vi.fn() }));
vi.mock("../lib/prisma", () => ({ prisma: db }));

const SECRET = process.env["JWT_SECRET"] ?? "";
const EXPIRED = {
  error: { code: "SESSION_EXPIRED", message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" },
};
const UNAUTHORIZED = { error: { code: "UNAUTHORIZED", message: "Bạn cần đăng nhập" } };
const FORBIDDEN = {
  error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
};

const SID = "AAAAAAAAAAAAAAAAAAAAAA";
const sidOf = (n: number) => String(n).padStart(22, "B");

const app = express();
app.use(cookieParser());
app.get("/private", requireAuth, (req, res) => {
  res.json({ user: req.user });
});
app.get("/admin-only", requireAuth, requireRole(Role.ADMIN), (_req, res) => {
  res.json({ ok: true });
});
app.get("/staff-area", requireAuth, requireRole(Role.STAFF, Role.ADMIN), (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

const withCookie = (path: string, token: string) =>
  request(app).get(path).set("Cookie", `access_token=${token}`);

// Cookie bị xoá: Set-Cookie access_token rỗng, hết hạn năm 1970
const expectCookieCleared = (res: request.Response) => {
  const cookies = res.get("Set-Cookie") ?? [];
  expect(cookies.some((c) => /^access_token=;/.test(c) && /Expires=Thu, 01 Jan 1970/.test(c))).toBe(
    true,
  );
};

// Ký token thủ công (payload / thuật toán tuỳ ý)
const sign = (payload: object, opts: jwt.SignOptions = {}, secret = SECRET) =>
  jwt.sign(payload, secret, { algorithm: "HS256", expiresIn: "7d", ...opts });

const subject = (id: number, tokenVersion = 0, sessionId = SID) => ({
  id,
  role: Role.CUSTOMER,
  tokenVersion,
  sessionId,
});
const token = (id = 1, tokenVersion = 0, sessionId = SID, role: Role = Role.CUSTOMER) =>
  signAccessToken({ ...subject(id, tokenVersion, sessionId), role });

let sessions: Map<string, SessionRow>;
const live = (over: Partial<SessionRow> = {}): SessionRow => ({
  userId: 1,
  expiresAt: new Date(Date.now() + 3_600_000),
  revokedAt: null,
  lastSeenAt: new Date(),
  role: Role.CUSTOMER,
  isActive: true,
  tokenVersion: 0,
  ...over,
});

beforeEach(() => {
  db.$queryRaw.mockReset();
  db.$executeRaw.mockReset();
  db.$executeRaw.mockResolvedValue(1);
  sessions = new Map([[SID, live()]]);
  db.$queryRaw.mockImplementation(async (_strings: unknown, sid: string) => {
    const row = sessions.get(sid);
    return row ? [row] : [];
  });
});

describe("requireAuth – không có phiên", () => {
  it("TC-081: không có cookie → 401 UNAUTHORIZED, không tra DB", async () => {
    const res = await request(app).get("/private");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it("TC-087: cookie rỗng → 401 UNAUTHORIZED", async () => {
    const res = await withCookie("/private", "");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
  });

  it("TC-088: token qua header Authorization (không có cookie) → 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/private").set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
  });
});

describe("requireAuth – token hỏng → 401 SESSION_EXPIRED và xoá cookie", () => {
  it("TC-087: cookie không phải JWT", async () => {
    const res = await withCookie("/private", "abc");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
  });

  it("TC-082: token đã hết hạn 1 giây", async () => {
    const now = Math.floor(Date.now() / 1000);
    const expired = jwt.sign(
      { sub: "1", role: "CUSTOMER", tv: 0, sid: SID, iat: now - 100, exp: now - 1 },
      SECRET,
      { algorithm: "HS256" },
    );
    const res = await withCookie("/private", expired);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
  });

  it("TC-083: ký bằng secret khác", async () => {
    const res = await withCookie(
      "/private",
      sign(
        { role: "CUSTOMER", tv: 0, sid: SID },
        { subject: "1" },
        "another_secret_that_is_at_least_32_chars!!",
      ),
    );
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
  });

  it("TC-084: sửa payload (role ADMIN) nhưng giữ chữ ký cũ", async () => {
    const [header, , signature] = token().split(".");
    const forged = Buffer.from(
      JSON.stringify({ role: "ADMIN", sub: "1", tv: 0, sid: SID, iat: 1, exp: 9_999_999_999 }),
    ).toString("base64url");
    const res = await withCookie("/private", `${header}.${forged}.${signature}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
  });

  it("TC-085: token alg none và token HS512 đều bị từ chối (chỉ nhận HS256)", async () => {
    const claims = { role: "CUSTOMER", tv: 0, sid: SID };
    const none = jwt.sign(claims, "", { algorithm: "none", subject: "1" });
    const hs512 = sign(claims, { subject: "1", algorithm: "HS512" });
    for (const t of [none, hs512]) {
      const res = await withCookie("/private", t);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(EXPIRED);
    }
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it.each(["abc", "1.5", "-1", "0", "01", "99999999999999999999"])(
    "TC-086: sub = %s → SESSION_EXPIRED, không 500",
    async (sub) => {
      const res = await withCookie(
        "/private",
        sign({ role: "CUSTOMER", tv: 0, sid: SID }, { subject: sub }),
      );
      expect(res.status).toBe(401);
      expect(res.body).toEqual(EXPIRED);
    },
  );

  it("TC-086: thiếu sub → SESSION_EXPIRED", async () => {
    const res = await withCookie("/private", sign({ role: "CUSTOMER", tv: 0, sid: SID }));
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
  });

  it("BR-18: token hợp lệ nhưng phiên / tài khoản không còn trong DB", async () => {
    const res = await withCookie("/private", token(2, 0, sidOf(2)));
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  });

  // people TC-073 (TL-5, ADR-0012): tài khoản ngừng hoạt động → 401 dù `tv` khớp, cookie bị xoá
  it("people TC-073: is_active = false (tv khớp) → SESSION_EXPIRED, xoá cookie", async () => {
    sessions.set(SID, live({ isActive: false }));
    const res = await withCookie("/private", token());
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

// account-tabs TC-936..938, design 9.4.1, 9.4.3: claim `sid` bắt buộc; mọi lý do cùng một mã lỗi
describe("requireAuth – phiên (sessions, ADR-0030)", () => {
  const expectExpired = async (t: string) => {
    const res = await withCookie("/private", t);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
  };

  it("TC-936: thiếu `sid` / sai dạng → 401, không tra DB", async () => {
    for (const sid of [
      undefined,
      "A".repeat(21),
      "A".repeat(23),
      `${"A".repeat(21)}+`,
      123,
      null,
    ]) {
      await expectExpired(sign({ role: "CUSTOMER", tv: 0, sid }, { subject: "1" }));
    }
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it("TC-936: sid đúng dạng nhưng không có trong DB → 401", async () => {
    await expectExpired(token(1, 0, "Z".repeat(22)));
  });

  it("TC-937: `sub` của user khác chủ phiên → 401", async () => {
    sessions.set(sidOf(9), live({ userId: 9 }));
    await expectExpired(token(1, 0, sidOf(9)));
  });

  it("TC-938: phiên đã thu hồi / hết hạn → 401", async () => {
    sessions.set(SID, live({ revokedAt: new Date() }));
    await expectExpired(token());
    sessions.set(SID, live({ expiresAt: new Date(Date.now() - 1000) }));
    await expectExpired(token());
  });

  it("claimsFromToken: thiếu `tv` → null (đã gỡ nhánh 'thiếu tv = 0')", () => {
    expect(claimsFromToken(sign({ role: "CUSTOMER", sid: SID }, { subject: "1" }))).toBeNull();
    expect(claimsFromToken(token(5, 2))).toEqual({ id: 5, tv: 2, sid: SID });
  });

  it("last_seen_at: còn mới → không ghi; quá 5 phút → ghi 1 lần, không chờ", async () => {
    await withCookie("/private", token());
    expect(db.$executeRaw).not.toHaveBeenCalled();
    sessions.set(SID, live({ lastSeenAt: new Date(Date.now() - 6 * 60_000) }));
    const res = await withCookie("/private", token());
    expect(res.status).toBe(200);
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("lỗi ghi last_seen_at không làm hỏng request", async () => {
    sessions.set(SID, live({ lastSeenAt: new Date(Date.now() - 6 * 60_000) }));
    db.$executeRaw.mockRejectedValue(new Error("db down"));
    expect((await withCookie("/private", token())).status).toBe(200);
  });
});

describe("requireAuth – token hợp lệ", () => {
  it("gán req.user với vai trò lấy từ DB, kèm sessionId", async () => {
    const res = await withCookie("/private", token());
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 1, role: "CUSTOMER", tokenVersion: 0, sessionId: SID });
    expect(res.get("Set-Cookie")).toBeUndefined();
  });

  it("TC-092: token ghi role ADMIN nhưng DB là CUSTOMER → route ADMIN trả 403", async () => {
    const res = await withCookie("/admin-only", token(1, 0, SID, Role.ADMIN));
    expect(res.status).toBe(403);
    expect(res.body).toEqual(FORBIDDEN);
  });

  describe("TC-113: biên hết hạn 7 ngày", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("7 ngày − 1 giây còn hạn, 7 ngày + 1 giây hết hạn", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const t0 = new Date("2026-11-07T00:00:00Z");
      vi.setSystemTime(t0);
      const t = token();
      const sevenDays = 7 * 24 * 60 * 60 * 1000;
      sessions.set(SID, live({ expiresAt: new Date(t0.getTime() + sevenDays) }));

      vi.setSystemTime(t0.getTime() + sevenDays - 1000);
      expect((await withCookie("/private", t)).status).toBe(200);

      vi.setSystemTime(t0.getTime() + sevenDays + 1000);
      const expired = await withCookie("/private", t);
      expect(expired.status).toBe(401);
      expect(expired.body).toEqual(EXPIRED);
    });
  });
});

describe("requireRole (AC-05.3, AC-05.5)", () => {
  const roleOf: Record<number, Role> = { 1: Role.CUSTOMER, 2: Role.STAFF, 3: Role.ADMIN };
  beforeEach(() => {
    for (const [id, role] of Object.entries(roleOf)) {
      sessions.set(sidOf(Number(id)), live({ userId: Number(id), role }));
    }
  });
  const as = (path: string, id: number) =>
    withCookie(path, token(id, 0, sidOf(id), roleOf[id] ?? Role.CUSTOMER));

  it("TC-105: route chỉ ADMIN – CUSTOMER 403, STAFF 403, ADMIN 200", async () => {
    const [c, s, a] = await Promise.all([
      as("/admin-only", 1),
      as("/admin-only", 2),
      as("/admin-only", 3),
    ]);
    expect(c.status).toBe(403);
    expect(c.body).toEqual(FORBIDDEN);
    expect(s.status).toBe(403);
    expect(s.body).toEqual(FORBIDDEN);
    expect(a.status).toBe(200);
  });

  it("TC-106: khu nhân viên – CUSTOMER 403, STAFF 200, ADMIN 200", async () => {
    const [c, s, a] = await Promise.all([
      as("/staff-area", 1),
      as("/staff-area", 2),
      as("/staff-area", 3),
    ]);
    expect(c.status).toBe(403);
    expect(s.status).toBe(200);
    expect(a.status).toBe(200);
  });
});

// my-account TC-060..TC-062 (ADR-0008, design 2.6): claim `tv` so với users.token_version
describe("requireAuth – token_version (my-account ADR-0008)", () => {
  const withVersion = (tokenVersion: number) => sessions.set(SID, live({ tokenVersion }));

  it("my-account TC-060: token không có `tv` → 401 SESSION_EXPIRED + xoá cookie (gỡ nhánh tv = 0)", async () => {
    withVersion(0);
    const res = await withCookie(
      "/private",
      sign({ role: "CUSTOMER", sid: SID }, { subject: "1" }),
    );
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expectCookieCleared(res);
  });

  it.each([["0"], ["1"], [-1], [1.5], [null], [true], [[]], [{}], [Number.MAX_SAFE_INTEGER + 2]])(
    "my-account TC-061: `tv` = %j (sai kiểu) → 401 SESSION_EXPIRED, không tra DB",
    async (tv) => {
      withVersion(0);
      const res = await withCookie(
        "/private",
        sign({ role: "CUSTOMER", tv, sid: SID }, { subject: "1" }),
      );
      expect(res.status).toBe(401);
      expect(res.body).toEqual(EXPIRED);
      expectCookieCleared(res);
      expect(db.$queryRaw).not.toHaveBeenCalled();
    },
  );

  it("my-account TC-062: DB token_version 1 – `tv` 0 và 2 → 401; `tv` 1 → qua, req.user có tokenVersion 1", async () => {
    withVersion(1);
    for (const tv of [0, 2]) {
      const res = await withCookie("/private", token(1, tv));
      expect(res.status).toBe(401);
      expect(res.body).toEqual(EXPIRED);
      expectCookieCleared(res);
    }
    const ok = await withCookie("/private", token(1, 1));
    expect(ok.status).toBe(200);
    expect(ok.body.user).toEqual({ id: 1, role: "CUSTOMER", tokenVersion: 1, sessionId: SID });
  });

  it("my-account TC-063 / TC-939: requireAuth đúng 1 câu truy vấn mỗi request", async () => {
    withVersion(0);
    await withCookie("/private", token());
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
