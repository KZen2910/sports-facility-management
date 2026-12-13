import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { expectNoSecrets } from "../../../test/assertions";
import { bookingBody, clusterA, postBookingBody } from "../../../test/bookingFixtures";
import { ensureTestDatabase, uniqueEmail } from "../../../test/db";
import {
  NOW,
  cancelMine,
  clearsCookie,
  listMine,
  mkRow,
  rowOf,
  sessionCookieOf,
  vn,
} from "../../../test/meFixtures";
import { sessionCookieFor } from "../../../test/sessionFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createPasswordLimiter } from "./me.rateLimit";
import { createMeRouter } from "./me.routes";
import * as meService from "./me.service";
import { captureLogs, type LogCapture } from "../../lib/logger";

// my-account POST /api/me/password, token_version, rate limit (test-cases mục 6–8:
// TC-050..TC-056, TC-060, TC-064, TC-070..TC-073). Cần MySQL test. "Bây giờ" giả = NOW.

const OLD = "Matkhau2025";
const NEW = "Matkhau2026";
const SECRET = process.env["JWT_SECRET"] ?? "";
const EXPIRED = {
  error: { code: "SESSION_EXPIRED", message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" },
};
const INVALID_CURRENT = {
  error: { code: "INVALID_CURRENT_PASSWORD", message: "Mật khẩu hiện tại không đúng" },
};
const TOO_MANY = {
  error: {
    code: "TOO_MANY_REQUESTS",
    message: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
  },
};

const seenTokens: string[] = [];
const consoleSpies: MockInstance[] = [];
// Log pino (bước 14) – kiểm cùng đầu ra console
let logs: LogCapture;
let oldHash = "";

// Tài khoản có mật khẩu OLD (bcrypt cost thấp cho nhanh; compare không phụ thuộc cost)
const mkUser = async (role: Role = Role.CUSTOMER) =>
  prisma.user.create({
    data: {
      email: uniqueEmail(role.toLowerCase()),
      name: "Người đổi mật khẩu",
      phone: "0944444444",
      role,
      passwordHash: oldHash,
    },
  });

const login = async (email: string, password = OLD) => {
  const res = await request(app).post("/api/auth/login").send({ email, password });
  const cookie = sessionCookieOf(res);
  if (cookie) seenTokens.push(cookie.slice("access_token=".length));
  return { res, cookie: cookie ?? "" };
};

const changePw = (
  cookie: string | undefined,
  body: Record<string, unknown>,
  target: express.Express = app,
) => {
  const req = request(target).post("/api/me/password");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body);
};

const pwBody = (currentPassword = OLD, newPassword = NEW) => ({
  currentPassword,
  newPassword,
  confirmPassword: newPassword,
});

const me = (cookie: string) => request(app).get("/api/auth/me").set("Cookie", cookie);

const tvOf = (cookie: string): unknown => {
  const payload = jwt.decode(cookie.slice("access_token=".length));
  return payload && typeof payload === "object" ? payload["tv"] : undefined;
};

const userRow = (id: number) =>
  prisma.user.findUniqueOrThrow({
    where: { id },
    select: { passwordHash: true, tokenVersion: true, name: true, phone: true },
  });

// App riêng có limiter đổi mật khẩu nhỏ (cấu hình thật 5 lần) – NODE_ENV=test nới lên 1000.
// trust proxy 1 để thử đổi IP bằng X-Forwarded-For (TC-072).
const limitedApp = () => {
  const a = express();
  a.set("trust proxy", 1);
  a.use(express.json());
  a.use(cookieParser());
  a.use("/api/me", createMeRouter({ passwordLimiter: createPasswordLimiter(5) }));
  a.use(errorHandler);
  return a;
};

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  oldHash = await bcrypt.hash(OLD, 4);
  for (const method of ["log", "info", "warn", "error"] as const) {
    consoleSpies.push(vi.spyOn(console, method));
  }
  logs = captureLogs();
  vi.useFakeTimers({ toFake: ["Date"] });
});

beforeEach(() => {
  vi.setSystemTime(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  // TC-056 (BR-11): không lần log nào chứa mật khẩu, chuỗi băm, token
  const logged = [
    ...logs.lines,
    consoleSpies
      .flatMap((spy) => spy.mock.calls)
      .map((args) => args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))))
      .join("\n"),
  ].join("\n");
  for (const secret of [OLD, NEW, "Matkhau2027", "SaiMatkhau1"]) {
    expect(logged).not.toContain(secret);
  }
  for (const token of seenTokens) expect(logged).not.toContain(token);
  expect(logged).not.toMatch(/\$2[aby]\$/);
  consoleSpies.forEach((spy) => spy.mockRestore());
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

// ---------------------------------------------------------------------------------------------
describe("POST /api/me/password", () => {
  it("TC-050, TC-051: 204 + cookie mới tv 1; cookie cũ (cả phiên này) bị 401; đăng nhập lại", async () => {
    const user = await mkUser();
    const c1 = (await login(user.email)).cookie;
    const c2 = (await login(user.email)).cookie;

    const res = await changePw(c1, pwBody());
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(res.get("Cache-Control")).toBe("no-store");
    const raw = (res.get("Set-Cookie") ?? []).find((c) => c.startsWith("access_token="));
    expect(raw).toMatch(/HttpOnly/);
    expect(raw).toMatch(/SameSite=Lax/);
    expect(raw).toMatch(/Path=\//);
    expect(raw).toMatch(/Max-Age=604800/);
    const expires = Date.parse(/Expires=([^;]+)/.exec(raw ?? "")?.[1] ?? "");
    expect(Math.abs(expires - (NOW.getTime() + 7 * 24 * 3600 * 1000))).toBeLessThan(2000);
    const c3 = sessionCookieOf(res)!;
    seenTokens.push(c3.slice("access_token=".length));
    expect(tvOf(c3)).toBe(1);

    const row = await userRow(user.id);
    expect(row.tokenVersion).toBe(1);
    expect(await bcrypt.compare(NEW, row.passwordHash)).toBe(true);

    expect((await me(c3)).status).toBe(200);
    for (const old of [c1, c2]) {
      const r = await me(old);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(EXPIRED);
      expect(clearsCookie(r)).toBe(true);
    }

    // TC-051
    const withOld = await login(user.email, OLD);
    expect(withOld.res.status).toBe(401);
    expect(withOld.res.body.error).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Email hoặc mật khẩu không đúng",
    });
    const withNew = await login(user.email, NEW);
    expect(withNew.res.status).toBe(200);
    expect(tvOf(withNew.cookie)).toBe(1);
    expect(JSON.stringify(withNew.res.body)).not.toContain("tokenVersion");
    expect((await me(withNew.cookie)).status).toBe(200);
  });

  it("TC-052: Nhân viên, Quản lý đổi được; không cookie → 401", async () => {
    for (const role of [Role.STAFF, Role.ADMIN]) {
      const user = await mkUser(role);
      const { cookie } = await login(user.email);
      const res = await changePw(cookie, pwBody());
      expect(res.status).toBe(204);
      expect((await me(sessionCookieOf(res)!)).status).toBe(200);
    }
    expect((await changePw(undefined, pwBody())).status).toBe(401);
  });

  it("TC-053: sai mật khẩu hiện tại → 422, không đổi, không Set-Cookie, phiên vẫn dùng được", async () => {
    const user = await mkUser();
    const { cookie } = await login(user.email);
    const before = await userRow(user.id);
    const res = await changePw(cookie, pwBody("SaiMatkhau1"));
    expect(res.status).toBe(422);
    expect(res.body).toEqual(INVALID_CURRENT);
    expect(res.get("Set-Cookie")).toBeUndefined();
    expect(await userRow(user.id)).toEqual(before);
    expect((await me(cookie)).status).toBe(200);
  });

  it("TC-054: dữ liệu sai → 400 theo ô (validate trước khi so mật khẩu); DB không đổi", async () => {
    const user = await mkUser();
    const { cookie } = await login(user.email);
    const before = await userRow(user.id);
    const policy = "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số";
    const cases: [Record<string, unknown>, string, string][] = [
      [{ ...pwBody(), currentPassword: "" }, "currentPassword", "Vui lòng nhập mật khẩu"],
      [{ ...pwBody(), newPassword: undefined }, "newPassword", "Vui lòng nhập mật khẩu"],
      [pwBody(OLD, "abcdefgh"), "newPassword", policy],
      [pwBody(OLD, "12345678"), "newPassword", policy],
      [pwBody(OLD, "abc1234"), "newPassword", policy],
      [pwBody(OLD, `${"a".repeat(64)}1`), "newPassword", "Mật khẩu tối đa 64 ký tự"],
      [
        { ...pwBody(), confirmPassword: "Matkhau2027" },
        "confirmPassword",
        "Mật khẩu nhập lại không khớp",
      ],
      [pwBody(OLD, OLD), "newPassword", "Mật khẩu mới phải khác mật khẩu hiện tại"],
      [pwBody("a".repeat(65)), "currentPassword", "Mật khẩu tối đa 64 ký tự"],
      [pwBody("SaiMatkhau1", "abcdefgh"), "newPassword", policy],
    ];
    for (const [body, field, message] of cases) {
      const res = await changePw(cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.details).toContainEqual({ field, message });
      expectNoSecrets(res.body);
    }
    expect(await userRow(user.id)).toEqual(before);
  });

  it("TC-055: 8 ký tự, 64 ký tự, chỉ khác hoa thường → 204", async () => {
    for (const next of ["abcdefg1", `${"a".repeat(63)}1`, OLD.toUpperCase()]) {
      const user = await mkUser();
      const { cookie } = await login(user.email);
      const res = await changePw(cookie, pwBody(OLD, next));
      expect(res.status, next).toBe(204);
      expect(await bcrypt.compare(next, (await userRow(user.id)).passwordHash)).toBe(true);
    }
  });

  it("token_version đã đổi sau requireAuth → 409 PASSWORD_CHANGE_CONFLICT trước khi so mật khẩu", async () => {
    const user = await mkUser();
    // Mô phỏng: requireAuth đọc tv 0, rồi một lần đổi khác commit (tv 1, hash mới) trước khi
    // changePassword đọc lại. Mật khẩu hiện tại gửi lên là mật khẩu CŨ (không khớp hash mới):
    // nếu so trước thì ra 422 (bị đếm limiter oan); kiểm tv trước → 409.
    const otherHash = await bcrypt.hash("Matkhau2099", 4);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: otherHash, tokenVersion: { increment: 1 } },
    });
    const session = { id: user.id, role: user.role, tokenVersion: 0, sessionId: "s".repeat(22) };

    for (const current of [OLD, "SaiMatkhau1"]) {
      const err: unknown = await meService.changePassword(session, pwBody(current)).then(
        () => null,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({
        status: 409,
        code: "PASSWORD_CHANGE_CONFLICT",
        message: "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang",
      });
    }
    const row = await userRow(user.id);
    expect(row.tokenVersion).toBe(1);
    expect(row.passwordHash).toBe(otherHash);
  });
});

// ---------------------------------------------------------------------------------------------
describe("token_version trong requireAuth (API)", () => {
  it("TC-060: token không có tv / sid → 401 (ADR-0030); token đủ claim – DB 0 → 200; DB 1 → 401 + xoá cookie", async () => {
    const user = await mkUser();
    const legacy = jwt.sign({ role: "CUSTOMER" }, SECRET, {
      subject: String(user.id),
      expiresIn: "7d",
      algorithm: "HS256",
    });
    const old = await me(`access_token=${legacy}`);
    expect(old.status).toBe(401);
    expect(old.body).toEqual(EXPIRED);
    const cookie = await sessionCookieFor({ id: user.id, role: Role.CUSTOMER });
    expect((await me(cookie)).status).toBe(200);
    await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: 1 } });
    const res = await me(cookie);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(EXPIRED);
    expect(clearsCookie(res)).toBe(true);
  });

  it("TC-064: sau khi đổi mật khẩu, cookie cũ bị 401 ở mọi route; không đơn / hồ sơ nào đổi", async () => {
    const a = await clusterA();
    const user = await mkUser();
    const c1 = (await login(user.email)).cookie;
    const c2 = (await login(user.email)).cookie;
    const row = await mkRow({
      userId: user.id,
      courtId: a.s1.id,
      startAt: vn("2026-11-16", "18:00"),
    });
    expect((await changePw(c1, pwBody())).status).toBe(204);
    const before = await userRow(user.id);
    const bookingRow = await rowOf(row.id);

    const responses = [
      await listMine(c2),
      await cancelMine(c2, row.id),
      await request(app).patch("/api/me").set("Cookie", c2).send({ name: "Đổi Trộm" }),
      await changePw(c2, pwBody(NEW, "Matkhau2027")),
      await postBookingBody(c2, bookingBody(a.s2.id, "2026-11-16", "18:00")),
    ];
    for (const r of responses) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual(EXPIRED);
    }
    expect(await rowOf(row.id)).toEqual(bookingRow);
    expect(await userRow(user.id)).toEqual(before);
    expect(await prisma.booking.count({ where: { userId: user.id } })).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
describe("Giới hạn thử đổi mật khẩu (limiter 5 lần sai / 15 phút / tài khoản)", () => {
  it("TC-070: 5 lần sai → 422; lần 6 đúng → 429, mật khẩu không đổi", async () => {
    const limited = limitedApp();
    const user = await mkUser();
    const { cookie } = await login(user.email);
    for (let i = 0; i < 5; i++) {
      expect((await changePw(cookie, pwBody("SaiMatkhau1"), limited)).status).toBe(422);
    }
    const sixth = await changePw(cookie, pwBody(), limited);
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual(TOO_MANY);
    const row = await userRow(user.id);
    expect(row.tokenVersion).toBe(0);
    expect(await bcrypt.compare(OLD, row.passwordHash)).toBe(true);
  });

  it("TC-071: chỉ đếm 422 – 400 và 204 không bị đếm", async () => {
    const limited = limitedApp();
    // Ca 1: 10 × 400, 4 × 422, rồi lần đúng → 204
    const u1 = await mkUser();
    const c1 = (await login(u1.email)).cookie;
    for (let i = 0; i < 10; i++) {
      expect((await changePw(c1, pwBody(OLD, "abcdefgh"), limited)).status).toBe(400);
    }
    for (let i = 0; i < 4; i++) {
      expect((await changePw(c1, pwBody("SaiMatkhau1"), limited)).status).toBe(422);
    }
    expect((await changePw(c1, pwBody(), limited)).status).toBe(204);

    // Ca 2: 4 × 422, 1 × 204, rồi lần sai thứ 5 vẫn là 422 (nếu 204 bị đếm thì đã 429);
    // sau đó tổng 422 = 5 nên request kế tiếp (kể cả đúng) → 429 như TC-070
    const u2 = await mkUser();
    const c2 = (await login(u2.email)).cookie;
    for (let i = 0; i < 4; i++) {
      expect((await changePw(c2, pwBody("SaiMatkhau1"), limited)).status).toBe(422);
    }
    const ok = await changePw(c2, pwBody(), limited);
    expect(ok.status).toBe(204);
    const c2b = sessionCookieOf(ok)!;
    expect((await changePw(c2b, pwBody("SaiMatkhau1", "Matkhau2027"), limited)).status).toBe(422);
    expect((await changePw(c2b, pwBody(NEW, "Matkhau2027"), limited)).status).toBe(429);
  });

  it("TC-072: theo tài khoản – khách khác cùng IP không bị chặn; đổi IP vẫn 429; route khác không bị chặn", async () => {
    const limited = limitedApp();
    const a = await clusterA();
    const ka = await mkUser();
    const kb = await mkUser();
    const ca = (await login(ka.email)).cookie;
    const cb = (await login(kb.email)).cookie;
    const ip = { "X-Forwarded-For": "203.0.113.5" };
    for (let i = 0; i < 5; i++) {
      await changePw(ca, pwBody("SaiMatkhau1"), limited).set(ip);
    }
    expect((await changePw(ca, pwBody(), limited).set(ip)).status).toBe(429);
    expect((await changePw(cb, pwBody("SaiMatkhau1"), limited).set(ip)).status).toBe(422);
    expect((await changePw(cb, pwBody(), limited).set(ip)).status).toBe(204);
    const otherIp = await changePw(ca, pwBody(), limited).set("X-Forwarded-For", "198.51.100.9");
    expect(otherIp.status).toBe(429);

    const row = await mkRow({
      userId: ka.id,
      courtId: a.s1.id,
      startAt: vn("2026-11-16", "18:00"),
    });
    expect(
      (await request(limited).patch("/api/me").set("Cookie", ca).send({ name: "Vẫn Sửa Được" }))
        .status,
    ).toBe(200);
    expect((await request(limited).get("/api/me/bookings").set("Cookie", ca)).status).toBe(200);
    expect(
      (await request(limited).post(`/api/me/bookings/${row.id}/cancel`).set("Cookie", ca)).status,
    ).toBe(200);
  });

  it("TC-073: 10 request sai gửi song song → đúng 5 × 422 + 5 × 429", async () => {
    const limited = limitedApp();
    const user = await mkUser();
    const { cookie } = await login(user.email);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => changePw(cookie, pwBody("SaiMatkhau1"), limited)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([422, 422, 422, 422, 422, 429, 429, 429, 429, 429]);
  });
});
