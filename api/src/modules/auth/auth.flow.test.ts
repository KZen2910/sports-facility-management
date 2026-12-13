import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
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
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { app } from "../../app";
import { expectNoSecrets } from "../../../test/assertions";
import { DUMMY_HASH } from "./auth.service";
import { captureLogs, type LogCapture } from "../../lib/logger";

// Luồng HTTP đầy đủ qua app thật (routes → validate → controller → service → cookie) với Prisma giả,
// để kiểm được khi máy không có MySQL. Hành vi phụ thuộc DB thật (unique index, utf8mb4, song song)
// vẫn nằm ở auth.int.test.ts.

const db = vi.hoisted(() => ({
  user: { create: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("../../lib/prisma", () => ({ prisma: db }));

// Phiên đăng nhập (ADR-0030): bảng `sessions` giả trong bộ nhớ. createSession / findSessionAuth /
// revokeOwnSession thật cần SQL thô và transaction nên được thay; việc ghi / đọc `sessions` thật được
// kiểm ở lib/sessions/sessions.int.test.ts.
const sess = vi.hoisted(() => ({
  rows: new Map<string, { userId: number; revoked: boolean }>(),
  getUser: (
    _id: number,
  ): { id: number; role: Role; tokenVersion: number; isActive: boolean } | undefined => undefined,
}));
vi.mock("../../lib/sessions/sessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/sessions/sessions")>();
  return {
    ...actual,
    createSession: async (userId: number) => {
      const sid = actual.newSessionCode();
      sess.rows.set(sid, { userId, revoked: false });
      return { sid, publicId: actual.newSessionCode(), expiresAt: new Date() };
    },
    findSessionAuth: async (sid: string) => {
      const row = sess.rows.get(sid);
      const user = row ? sess.getUser(row.userId) : undefined;
      if (!row || !user) return null;
      return {
        userId: user.id,
        role: user.role,
        tokenVersion: user.tokenVersion,
        isActive: user.isActive,
        expiresAt: new Date(Date.now() + 3_600_000),
        revoked: row.revoked,
        lastSeenAt: new Date(),
      };
    },
    cookieMatchesSession: async (claims: { id: number; sid: string; tv: number }) => {
      const row = sess.rows.get(claims.sid);
      const user = row ? sess.getUser(row.userId) : undefined;
      return !!row && !!user && user.id === claims.id && user.tokenVersion === claims.tv;
    },
    revokeOwnSession: async (claims: { id: number; sid: string; tv: number }) => {
      const row = sess.rows.get(claims.sid);
      const user = row ? sess.getUser(row.userId) : undefined;
      if (!row || !user || user.tokenVersion !== claims.tv) return false;
      row.revoked = true;
      return true;
    },
  };
});

const PASSWORD = "abcd1234";
const SECRET = process.env["JWT_SECRET"] ?? "";
const PUBLIC_KEYS = [
  "avatarUrl",
  "birthDate",
  "coverUrl",
  "email",
  "gender",
  "id",
  "name",
  "phone",
  "role",
];

type StoredUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  birthDate: Date | null;
  gender: string | null;
  passwordHash: string;
  tokenVersion: number;
  isActive: boolean;
};

let passwordHash = "";
const users = new Map<number, StoredUser>();
sess.getUser = (id) => users.get(id);
const seenTokens: string[] = [];
const consoleSpies: MockInstance[] = [];
// Log pino (bước 14) – kiểm cùng đầu ra console
let logs: LogCapture;

const validRegister = (overrides: Record<string, unknown> = {}) => ({
  name: "Nguyễn Văn A",
  email: "flow@test.local",
  password: PASSWORD,
  confirmPassword: PASSWORD,
  phone: "0912345678",
  ...overrides,
});

const accessCookie = (res: request.Response): string | undefined =>
  (res.get("Set-Cookie") ?? []).find((c) => c.startsWith("access_token="));

const tokenOf = (res: request.Response): string => {
  const token = /^access_token=([^;]*)/.exec(accessCookie(res) ?? "")?.[1] ?? "";
  if (token) seenTokens.push(token);
  return token;
};

// Cookie ký tay cho user `id` kèm một dòng phiên giả (token phải có `tv` và `sid`, ADR-0030)
const signFor = (id: number, role: Role = Role.CUSTOMER) => {
  const sid = randomBytes(16).toString("base64url");
  sess.rows.set(sid, { userId: id, revoked: false });
  return jwt.sign({ role, tv: 0, sid }, SECRET, {
    subject: String(id),
    expiresIn: "7d",
    algorithm: "HS256",
  });
};

const me = (token: string) =>
  request(app).get("/api/auth/me").set("Cookie", `access_token=${token}`);

const bookingBody = {
  courtId: 1,
  startAt: "2030-01-01T11:00:00.000Z",
  endAt: "2030-01-01T12:00:00.000Z",
};

// TC-110: cookie phiên đúng thuộc tính BR-07 (NODE_ENV=test nên không có Secure)
const expectSessionCookie = (res: request.Response) => {
  const cookie = accessCookie(res);
  expect(cookie).toMatch(/^access_token=[\w-]+\.[\w-]+\.[\w-]+;/);
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Lax/);
  expect(cookie).toMatch(/Path=\//);
  expect(cookie).toMatch(/Max-Age=604800/);
  expect(cookie).not.toMatch(/Secure/);
  const expires = Date.parse(/Expires=([^;]+)/.exec(cookie ?? "")?.[1] ?? "");
  expect(Math.abs(expires - (Date.now() + 7 * 24 * 3600 * 1000))).toBeLessThan(60_000);
};

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 10);
  for (const method of ["log", "info", "warn", "error"] as const) {
    consoleSpies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  }
  logs = captureLogs();
});

afterAll(() => {
  // TC-115 (BR-05): không lần log nào chứa mật khẩu, token hay chuỗi băm
  const logged = [
    ...logs.lines,
    consoleSpies
      .flatMap((spy) => spy.mock.calls)
      .map((args) => args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))))
      .join("\n"),
  ].join("\n");
  expect(logged).not.toContain(PASSWORD);
  for (const token of seenTokens) expect(logged).not.toContain(token);
  expect(logged).not.toMatch(/\$2[aby]\$/);
  consoleSpies.forEach((spy) => spy.mockRestore());
});

beforeEach(() => {
  users.clear();
  users.set(1, {
    id: 1,
    name: "Khách",
    email: "cus@test.local",
    phone: null,
    role: Role.CUSTOMER,
    birthDate: null,
    gender: null,
    passwordHash,
    tokenVersion: 0,
    isActive: true,
  });
  users.set(2, {
    ...users.get(1)!,
    id: 2,
    name: "Nhân viên",
    email: "staff@test.local",
    role: Role.STAFF,
  });
  users.set(3, {
    ...users.get(1)!,
    id: 3,
    name: "Quản lý",
    email: "admin@test.local",
    role: Role.ADMIN,
  });

  sess.rows.clear();
  db.user.create.mockReset();
  db.user.findUnique.mockReset();
  // Giả lập findUnique theo id hoặc email, áp đúng `select` (chỉ trả cột được chọn)
  db.user.findUnique.mockImplementation(
    async ({
      where,
      select,
    }: {
      where: { id?: number; email?: string };
      select?: Record<string, boolean>;
    }) => {
      const found = [...users.values()].find((u) =>
        where.id !== undefined ? u.id === where.id : u.email === where.email,
      );
      if (!found) return null;
      if (!select) return found;
      return Object.fromEntries(
        Object.entries(found).filter(([k]) => select[k as keyof typeof select]),
      );
    },
  );
  db.user.create.mockImplementation(
    async ({
      data,
      select,
    }: {
      data: Omit<StoredUser, "id" | "tokenVersion" | "isActive" | "birthDate" | "gender">;
      select: Record<string, boolean>;
    }) => {
      if ([...users.values()].some((u) => u.email === data.email)) {
        throw new Prisma.PrismaClientKnownRequestError(
          "Unique constraint failed on the constraint: `users_email_key`",
          { code: "P2002", clientVersion: "7.10.1" },
        );
      }
      // token_version có DEFAULT 0 trong DB (ADR-0008)
      const created: StoredUser = {
        id: users.size + 1,
        tokenVersion: 0,
        isActive: true,
        birthDate: null,
        gender: null,
        ...data,
      };
      users.set(created.id, created);
      return Object.fromEntries(Object.entries(created).filter(([k]) => select[k]));
    },
  );
});

describe("POST /api/auth/register (luồng HTTP, Prisma giả)", () => {
  it("TC-001 / TC-002 / TC-110 / TC-114 / TC-140: 201, đúng 9 khoá, cookie đúng, /me dùng được ngay", async () => {
    const res = await request(app).post("/api/auth/register").send(validRegister());
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.data).sort()).toEqual(PUBLIC_KEYS);
    expect(res.body.data).toMatchObject({
      name: "Nguyễn Văn A",
      email: "flow@test.local",
      phone: "0912345678",
      role: "CUSTOMER",
    });
    expect(typeof res.body.data.id).toBe("number");
    expect(res.get("Content-Type")).toMatch(/application\/json/);
    expectSessionCookie(res);
    expectNoSecrets(res.body);

    const meRes = await me(tokenOf(res));
    expect(meRes.status).toBe(200);
    expect(meRes.body.data).toEqual(res.body.data);
    expect(accessCookie(meRes)).toBeUndefined(); // TC-114: không tự gia hạn
    expectNoSecrets(meRes.body);
  });

  it("TC-003 / TC-004 / TC-005 / TC-006: phone thiếu hoặc rỗng → null; email, họ tên được chuẩn hoá trước khi lưu", async () => {
    const noPhone = await request(app)
      .post("/api/auth/register")
      .send(
        validRegister({ phone: undefined, email: "  QA.Upper@Test.LOCAL  ", name: "   Trần B   " }),
      );
    expect(noPhone.status).toBe(201);
    expect(noPhone.body.data).toMatchObject({
      phone: null,
      email: "qa.upper@test.local",
      name: "Trần B",
    });
    expect(db.user.create.mock.calls[0]?.[0].data).toMatchObject({
      phone: null,
      email: "qa.upper@test.local",
      name: "Trần B",
    });

    const emptyPhone = await request(app)
      .post("/api/auth/register")
      .send(validRegister({ phone: "", email: "empty-phone@test.local" }));
    expect(emptyPhone.status).toBe(201);
    expect(emptyPhone.body.data.phone).toBeNull();
    expect(db.user.create.mock.calls[1]?.[0].data.phone).toBeNull();
  });

  it("TC-008 / TC-042: hash bcrypt cost 10 của mật khẩu thật; id, passwordHash, createdAt trong body bị bỏ qua", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegister({ id: 999999, passwordHash: "$2b$10$abc", createdAt: "2000-01-01" }));
    expect(res.status).toBe(201);
    expect(res.body.data.id).not.toBe(999999);

    const data = db.user.create.mock.calls[0]?.[0].data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["email", "name", "passwordHash", "phone", "role"]);
    expect(data["passwordHash"]).toMatch(/^\$2[ab]\$10\$.{53}$/);
    expect(await bcrypt.compare(PASSWORD, String(data["passwordHash"]))).toBe(true);
  });

  it.each(["ADMIN", "STAFF"])(
    "TC-040 / TC-041: gửi role %s → vẫn CUSTOMER ở response, dữ liệu lưu và /me",
    async (role) => {
      const res = await request(app)
        .post("/api/auth/register")
        .send(validRegister({ role, email: `role-${role}@test.local` }));
      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe("CUSTOMER");
      expect(db.user.create.mock.calls[0]?.[0].data.role).toBe(Role.CUSTOMER);
      const meRes = await me(tokenOf(res));
      expect(meRes.body.data.role).toBe("CUSTOMER");
    },
  );

  it("TC-030 / TC-031 / TC-036: email đã dùng (khác hoa thường) → 409, không cookie, không lộ chi tiết Prisma", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegister({ email: " CUS@Test.LOCAL " }));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: "EMAIL_TAKEN", message: "Email này đã được sử dụng" },
    });
    expect(accessCookie(res)).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/P2002|Unique constraint|users_email_key|prisma/i);
  });

  it("TC-142: lỗi DB không lường trước → 500 chung, không lộ ECONNREFUSED / stack", async () => {
    db.user.create.mockRejectedValue(new Error("connect ECONNREFUSED 127.0.0.1:3306"));
    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegister({ email: "down@test.local" }));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Lỗi hệ thống, vui lòng thử lại sau" },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|3306|at /);
    expect(accessCookie(res)).toBeUndefined();
  });

  it("TC-145: họ tên chứa <script> trả nguyên văn dạng JSON", async () => {
    const name = "<script>alert(1)</script>";
    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegister({ name, email: "xss@test.local" }));
    expect(res.status).toBe(201);
    expect(res.get("Content-Type")).toMatch(/application\/json/);
    expect(res.body.data.name).toBe(name);
  });
});

describe("POST /api/auth/login (luồng HTTP, Prisma giả)", () => {
  it.each([
    [1, Role.CUSTOMER],
    [2, Role.STAFF],
    [3, Role.ADMIN],
  ])(
    "TC-050 / TC-051 / TC-052 / TC-110: user %i đăng nhập → 200, role %s, cookie đúng",
    async (id, role) => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: users.get(id)!.email, password: PASSWORD });
      expect(res.status).toBe(200);
      expect(Object.keys(res.body.data).sort()).toEqual(PUBLIC_KEYS);
      expect(res.body.data.role).toBe(role);
      expectSessionCookie(res);
      expectNoSecrets(res.body);
      tokenOf(res);
    },
  );

  it("TC-053 / TC-054 / TC-140: sai mật khẩu và email không tồn tại trả giống hệt nhau, không cookie", async () => {
    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "cus@test.local", password: "sai12345" });
    const unknownEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "none@test.local", password: "sai12345" });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual({
      error: { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng" },
    });
    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(accessCookie(wrongPassword)).toBeUndefined();
    expect(accessCookie(unknownEmail)).toBeUndefined();
    expectNoSecrets(wrongPassword.body);
  });

  it("TC-057 / TC-058 / TC-059: email chữ hoa / có khoảng trắng đăng nhập được; mật khẩu phân biệt hoa thường", async () => {
    for (const email of ["CUS@TEST.LOCAL", "  cus@test.local  "]) {
      const res = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
      expect(res.status).toBe(200);
    }
    const upper = await request(app)
      .post("/api/auth/login")
      .send({ email: "cus@test.local", password: PASSWORD.toUpperCase() });
    expect(upper.status).toBe(401);
  });

  it("TC-062 / TC-063: mật khẩu ngắn hoặc chuỗi SQL injection → 401, không 400 / 500", async () => {
    for (const [email, password] of [
      ["none@test.local", "abc"],
      ["cus@test.local", "' OR '1'='1"],
    ]) {
      const res = await request(app).post("/api/auth/login").send({ email, password });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    }
  });

  it("TC-131: 20 lần đăng nhập liên tiếp (cả sai) không bị 429 khi NODE_ENV=test", async () => {
    for (let i = 0; i < 20; i += 1) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "cus@test.local", password: i % 2 ? PASSWORD : "sai12345" });
      expect(res.status).not.toBe(429);
    }
  });

  it("BR-09: DUMMY_HASH có cost 10 và so sánh trả false (không ném lỗi, không thoát sớm)", async () => {
    expect(bcrypt.getRounds(DUMMY_HASH)).toBe(10);
    await expect(bcrypt.compare(PASSWORD, DUMMY_HASH)).resolves.toBe(false);
  });
});

describe("Đăng xuất và /me (luồng HTTP, Prisma giả)", () => {
  it("TC-070 / TC-071: đăng nhập → đăng xuất xoá cookie → /me 401 UNAUTHORIZED", async () => {
    const agent = request.agent(app);
    const loginRes = await agent
      .post("/api/auth/login")
      .send({ email: "cus@test.local", password: PASSWORD });
    expect(loginRes.status).toBe(200);
    tokenOf(loginRes);

    const out = await agent.post("/api/auth/logout");
    expect(out.status).toBe(204);
    expect(out.text).toBe("");
    const cleared = accessCookie(out);
    expect(cleared).toMatch(/^access_token=;/);
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    expect(cleared).toMatch(/Path=\//);
    expect(cleared).toMatch(/HttpOnly/);
    expect(cleared).toMatch(/SameSite=Lax/);

    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe("UNAUTHORIZED");
  });

  it("TC-080 / TC-093: /me trả đúng 9 khoá, đọc từ DB (tên mới)", async () => {
    users.set(1, { ...users.get(1)!, name: "Tên mới" });
    const res = await me(signFor(1));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(PUBLIC_KEYS);
    expect(res.body.data.name).toBe("Tên mới");
    expectNoSecrets(res.body);
  });

  it("TC-089: tài khoản bị xoá → 401 SESSION_EXPIRED và xoá cookie", async () => {
    const token = signFor(1);
    users.delete(1);
    const res = await me(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
    expect(accessCookie(res)).toMatch(/^access_token=;.*Expires=Thu, 01 Jan 1970/);
  });

  it("TC-148 / BUG-03: tài khoản bị xoá giữa requireAuth và getMe → 401 SESSION_EXPIRED và xoá cookie", async () => {
    const token = signFor(1);
    // Lần 1 (requireAuth) còn user, lần 2 (getMe) đã bị xoá
    // (requireAuth đọc bảng phiên giả; getMe là lần đọc users duy nhất)
    db.user.findUnique.mockResolvedValueOnce(null);
    const res = await me(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
    expect(accessCookie(res)).toMatch(/^access_token=;.*Expires=Thu, 01 Jan 1970/);
  });
});

describe("Phân quyền POST /api/bookings (luồng HTTP, Prisma giả)", () => {
  const postBooking = (token: string, body: object = bookingBody) =>
    request(app).post("/api/bookings").set("Cookie", `access_token=${token}`).send(body);

  it("TC-090: tài khoản bị xoá → 401 SESSION_EXPIRED, không 500", async () => {
    const token = signFor(1);
    users.delete(1);
    const res = await postBooking(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
  });

  it.each([
    [2, "STAFF"],
    [3, "ADMIN"],
  ])("TC-101 / TC-102: user %i (%s) đặt sân → 403 FORBIDDEN", async (id) => {
    const res = await postBooking(signFor(id, users.get(id)!.role));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
    });
  });

  it("TC-091: token ghi CUSTOMER nhưng DB đã đổi sang STAFF → /me trả STAFF, đặt sân 403", async () => {
    const token = signFor(1, Role.CUSTOMER);
    users.set(1, { ...users.get(1)!, role: Role.STAFF });
    expect((await me(token)).body.data.role).toBe("STAFF");
    expect((await postBooking(token)).status).toBe(403);
  });

  it("TC-103: khách gửi body {} → 400 (qua requireAuth + requireRole, dừng ở validate)", async () => {
    const res = await postBooking(signFor(1), {});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("TC-104: STAFF gửi body {} → 403 (kiểm tra quyền trước validate, không lộ schema)", async () => {
    const res = await postBooking(signFor(2, Role.STAFF), {});
    expect(res.status).toBe(403);
    expect(res.body.error.details).toBeUndefined();
  });
});
