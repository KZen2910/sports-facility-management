import bcrypt from "bcryptjs";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { validate } from "../../middlewares/validate";
import * as authController from "./auth.controller";
import { LOGIN_LIMIT } from "./auth.rateLimit";
import { loginSchema } from "./auth.schema";
import { expectNoSecrets } from "../../../test/assertions";
import {
  TEST_PASSWORD,
  cleanupTestUsers,
  createUser,
  ensureTestDatabase,
  uniqueEmail,
} from "../../../test/db";
import { captureLogs, type LogCapture } from "../../lib/logger";

// Test tích hợp CẦN MySQL thật (database "*_test", xem api/.env.test.example).
// Chuẩn bị: cd api && npm run test:db:prepare. Chạy riêng: npm run test:int
// Mỗi test tạo user email "test-...@test.local" và dọn ở afterAll.

const INVALID_CREDENTIALS = {
  error: { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng" },
};
const SESSION_EXPIRED = {
  error: { code: "SESSION_EXPIRED", message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" },
};
const FORBIDDEN = {
  error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này" },
};

// Body đặt sân hợp lệ theo schema (bị chặn ở requireAuth / requireRole nên không cần sân thật)
const bookingBody = {
  courtId: 1,
  startAt: "2030-01-01T11:00:00.000Z",
  endAt: "2030-01-01T12:00:00.000Z",
};

const registerBody = (overrides: Record<string, unknown> = {}) => ({
  name: "Nguyễn Văn A",
  email: uniqueEmail("reg"),
  password: TEST_PASSWORD,
  confirmPassword: TEST_PASSWORD,
  ...overrides,
});

// Mọi token / mật khẩu đã thấy trong suite, để kiểm tra không bị log (TC-115)
const seenTokens: string[] = [];

const accessCookie = (res: request.Response): string | undefined =>
  (res.get("Set-Cookie") ?? []).find((c) => c.startsWith("access_token="));

const tokenOf = (res: request.Response): string => {
  const token = /^access_token=([^;]*)/.exec(accessCookie(res) ?? "")?.[1] ?? "";
  if (token) seenTokens.push(token);
  return token;
};

const register = (body: Record<string, unknown>) =>
  request(app).post("/api/auth/register").send(body);
const login = (email: string, password = TEST_PASSWORD) =>
  request(app).post("/api/auth/login").send({ email, password });
const me = (token: string) =>
  request(app).get("/api/auth/me").set("Cookie", `access_token=${token}`);
const postBooking = (token: string, body: object = bookingBody) =>
  request(app).post("/api/bookings").set("Cookie", `access_token=${token}`).send(body);

// Đăng nhập một user có sẵn, trả token
const loginToken = async (email: string) => {
  const res = await login(email);
  expect(res.status).toBe(200);
  return tokenOf(res);
};

const consoleSpies: MockInstance[] = [];
// Log pino (bước 14) – kiểm cùng đầu ra console
let logs: LogCapture;
let dbReady = false;

beforeAll(async () => {
  await ensureTestDatabase();
  dbReady = true;
  await cleanupTestUsers();
  for (const method of ["log", "info", "warn", "error"] as const) {
    consoleSpies.push(vi.spyOn(console, method));
  }
  logs = captureLogs();
});

// Chỉ dọn dẹp, không assert: dọn dữ liệu và đóng kết nối luôn chạy kể cả khi có test đỏ.
// Kiểm tra log (TC-115) là test cuối file.
afterAll(async () => {
  consoleSpies.forEach((spy) => spy.mockRestore());
  try {
    if (dbReady) await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST /api/auth/register – thành công", () => {
  it("TC-001 / TC-002 / TC-110 / TC-114: 201, PublicUser, cookie đúng, /me dùng được ngay", async () => {
    const body = registerBody({ phone: "0912345678" });
    const res = await register(body);
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.data).sort()).toEqual([
      "avatarUrl",
      "birthDate",
      "coverUrl",
      "email",
      "gender",
      "id",
      "name",
      "phone",
      "role",
    ]);
    expect(res.body.data).toMatchObject({
      name: "Nguyễn Văn A",
      email: body.email,
      phone: "0912345678",
      role: "CUSTOMER",
    });
    expect(typeof res.body.data.id).toBe("number");
    expectNoSecrets(res.body);

    const cookie = accessCookie(res) ?? "";
    expect(cookie).toMatch(/^access_token=[\w-]+\.[\w-]+\.[\w-]+;/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=604800/);
    expect(cookie).not.toMatch(/Secure/);
    const expires = Date.parse(/Expires=([^;]+)/.exec(cookie)?.[1] ?? "");
    expect(Math.abs(expires - (Date.now() + 604_800_000))).toBeLessThan(60_000);

    const meRes = await me(tokenOf(res));
    expect(meRes.status).toBe(200);
    expect(meRes.body.data).toEqual(res.body.data);
    expect(meRes.get("Set-Cookie")).toBeUndefined(); // không tự gia hạn phiên
  });

  it("TC-003 / TC-004 / Q-QA-04: không gửi phone, phone rỗng, phone null → null", async () => {
    for (const phone of [undefined, "", null]) {
      const res = await register(registerBody(phone === undefined ? {} : { phone }));
      expect(res.status).toBe(201);
      expect(res.body.data.phone).toBeNull();
    }
  });

  it("Q-QA-03: phone '+84 912-345-678' lưu dạng chuẩn hoá", async () => {
    const res = await register(registerBody({ phone: "+84 912-345-678" }));
    expect(res.status).toBe(201);
    expect(res.body.data.phone).toBe("0912345678");
  });

  it("TC-005: email được trim và đổi chữ thường, DB lưu đúng", async () => {
    const lower = uniqueEmail("upper");
    const res = await register(registerBody({ email: `  ${lower.toUpperCase()}  ` }));
    expect(res.status).toBe(201);
    expect(res.body.data.email).toBe(lower);
    const row = await prisma.user.findUnique({ where: { email: lower } });
    expect(row?.email).toBe(lower);
  });

  it("TC-006: họ tên được trim", async () => {
    const res = await register(registerBody({ name: "   Trần B   " }));
    expect(res.body.data.name).toBe("Trần B");
  });

  it("TC-007: họ tên 100 ký tự có dấu lưu đủ", async () => {
    const name = "ệ".repeat(100);
    const res = await register(registerBody({ name }));
    expect(res.status).toBe(201);
    const row = await prisma.user.findUnique({ where: { id: res.body.data.id } });
    expect(row?.name).toBe(name);
  });

  it("TC-008: mật khẩu lưu dạng bcrypt cost 10", async () => {
    const res = await register(registerBody());
    const row = await prisma.user.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.passwordHash).toHaveLength(60);
    expect(row.passwordHash).toMatch(/^\$2[ab]\$10\$/);
    expect(row.passwordHash).not.toBe(TEST_PASSWORD);
    expect(await bcrypt.compare(TEST_PASSWORD, row.passwordHash)).toBe(true);
  });

  it("TC-009: khoảng trắng là một phần mật khẩu", async () => {
    const email = uniqueEmail("space");
    const pw = " abcd 1234 ";
    expect(
      (await register(registerBody({ email, password: pw, confirmPassword: pw }))).status,
    ).toBe(201);
    expect((await login(email, pw)).status).toBe(200);
    expect((await login(email, "abcd 1234")).status).toBe(401);
  });

  it("TC-145: họ tên chứa <script> được trả nguyên văn dạng JSON", async () => {
    const name = "<script>alert(1)</script>";
    const res = await register(registerBody({ name }));
    expect(res.status).toBe(201);
    expect(res.get("Content-Type")).toMatch(/application\/json/);
    expect(res.body.data.name).toBe(name);
  });

  it("Q-QA-09: đang đăng nhập vẫn đăng ký được, cookie mới thay cookie cũ", async () => {
    const first = await register(registerBody());
    const second = await request(app)
      .post("/api/auth/register")
      .set("Cookie", `access_token=${tokenOf(first)}`)
      .send(registerBody());
    expect(second.status).toBe(201);
    const meRes = await me(tokenOf(second));
    expect(meRes.body.data.id).toBe(second.body.data.id);
  });
});

describe("POST /api/auth/register – email đã dùng", () => {
  it("TC-011: dữ liệu sai thì không tạo dòng mới", async () => {
    const email = uniqueEmail("short");
    expect((await register(registerBody({ email, name: "A" }))).status).toBe(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it("TC-030 / TC-036: đăng ký 2 lần tuần tự → 409, không cookie, không lộ chi tiết DB", async () => {
    const email = uniqueEmail("dup");
    expect((await register(registerBody({ email }))).status).toBe(201);
    const res = await register(registerBody({ email }));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: "EMAIL_TAKEN", message: "Email này đã được sử dụng" },
    });
    expect(accessCookie(res)).toBeUndefined();
    expect(res.text).not.toMatch(/P2002|Unique constraint|users_email_key|prisma/i);
    expect(res.text).not.toMatch(/\n\s+at /); // không có dòng stack trace
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("TC-031: email khác hoa thường, có khoảng trắng → 409", async () => {
    const email = uniqueEmail("case");
    await register(registerBody({ email }));
    const res = await register(registerBody({ email: `${email.toUpperCase()} ` }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("TC-032: trùng email của tài khoản STAFF → 409, vai trò STAFF không đổi", async () => {
    const staff = await createUser({ role: Role.STAFF });
    const res = await register(registerBody({ email: staff.email }));
    expect(res.status).toBe(409);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
    expect(row.role).toBe(Role.STAFF);
  });

  it("TC-033 (bắt buộc): 2 request song song cùng email → 1 × 201, 1 × 409", async () => {
    const email = uniqueEmail("par");
    const results = await Promise.all([
      register(registerBody({ email })),
      register(registerBody({ email })),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("TC-034: song song, email khác hoa thường → 1 × 201, 1 × 409", async () => {
    const email = uniqueEmail("par2");
    const results = await Promise.all([
      register(registerBody({ email })),
      register(registerBody({ email: `  ${email.toUpperCase()}` })),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("TC-035: 5 request song song → 1 × 201, 4 × 409, không 500", async () => {
    const email = uniqueEmail("par5");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => register(registerBody({ email }))),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
  });
});

describe("POST /api/auth/register – cố chọn vai trò (AC-01.4)", () => {
  it.each(["ADMIN", "STAFF"])("TC-040 / TC-041: role %s bị bỏ qua → CUSTOMER", async (role) => {
    const res = await register(registerBody({ role }));
    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe("CUSTOMER");
    const row = await prisma.user.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.role).toBe(Role.CUSTOMER);
    expect((await me(tokenOf(res))).body.data.role).toBe("CUSTOMER");
  });

  it("TC-042: id, passwordHash, createdAt trong body bị bỏ qua", async () => {
    const email = uniqueEmail("mass");
    const res = await register(
      registerBody({ email, id: 999_999, passwordHash: "$2b$10$abc", createdAt: "2000-01-01" }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data.id).not.toBe(999_999);
    expect((await login(email)).status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { email } });
    // createdAt do DB đặt, không lấy "2000-01-01" từ body. Dung sai 1 ngày để không phụ thuộc
    // múi giờ của máy chạy test và của MySQL.
    expect(Math.abs(row.createdAt.getTime() - Date.now())).toBeLessThan(24 * 60 * 60 * 1000);
  });
});

describe("POST /api/auth/login", () => {
  it.each([Role.CUSTOMER, Role.STAFF, Role.ADMIN])(
    "TC-050 / TC-051 / TC-052: đăng nhập %s → 200, PublicUser, có cookie",
    async (role) => {
      const user = await createUser({ role });
      const res = await login(user.email);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: null,
        role,
        birthDate: null,
        gender: null,
        avatarUrl: null,
        coverUrl: null,
      });
      const cookie = accessCookie(res) ?? "";
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(cookie).toMatch(/Max-Age=604800/);
      tokenOf(res);
      expectNoSecrets(res.body);
    },
  );

  it("TC-053 / TC-054: sai mật khẩu và email không tồn tại trả giống hệt nhau", async () => {
    const user = await createUser();
    const wrongPassword = await login(user.email, "sai_mat_khau1");
    const noUser = await login(uniqueEmail("ghost"), "sai_mat_khau1");
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual(INVALID_CREDENTIALS);
    expect(noUser.status).toBe(wrongPassword.status);
    expect(noUser.body).toEqual(wrongPassword.body);
    expect(accessCookie(wrongPassword)).toBeUndefined();
    expect(accessCookie(noUser)).toBeUndefined();
  });

  it("TC-057 / TC-058: email chữ hoa hoặc có khoảng trắng vẫn đăng nhập được", async () => {
    const user = await createUser();
    expect((await login(user.email.toUpperCase())).status).toBe(200);
    expect((await login(`  ${user.email}  `)).status).toBe(200);
  });

  it("TC-059: mật khẩu phân biệt hoa thường", async () => {
    const user = await createUser();
    expect((await login(user.email, TEST_PASSWORD.toUpperCase())).body).toEqual(
      INVALID_CREDENTIALS,
    );
  });

  it("TC-062: không áp quy tắc mật khẩu khi đăng nhập → 401, không 400", async () => {
    const res = await login(uniqueEmail("ghost"), "abc");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(INVALID_CREDENTIALS);
  });

  it("TC-063: mật khẩu là chuỗi SQL injection → 401", async () => {
    const user = await createUser();
    expect((await login(user.email, "' OR '1'='1")).status).toBe(401);
  });

  it("TC-131: 20 lần đăng nhập liên tiếp không bị 429 khi NODE_ENV=test", async () => {
    const user = await createUser();
    for (let i = 0; i < 20; i++) {
      const res = await login(user.email, i % 2 ? TEST_PASSWORD : "sai_mat_khau1");
      expect(res.status).not.toBe(429);
    }
  });
});

describe("Đăng xuất (US-03)", () => {
  it("TC-070 / TC-071: agent đăng nhập → đăng xuất → /me 401 UNAUTHORIZED", async () => {
    const user = await createUser();
    const agent = request.agent(app);
    const loginRes = await agent
      .post("/api/auth/login")
      .send({ email: user.email, password: TEST_PASSWORD });
    tokenOf(loginRes);
    expect((await agent.get("/api/auth/me")).status).toBe(200);

    const out = await agent.post("/api/auth/logout");
    expect(out.status).toBe(204);
    expect(accessCookie(out)).toMatch(/^access_token=;.*Expires=Thu, 01 Jan 1970/);

    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe("UNAUTHORIZED");
  });

  it("TC-074 (ADR-0030 thay hành vi cũ của ADR-0002): token chép trước khi đăng xuất bị 401 ngay", async () => {
    const user = await createUser();
    const token = await loginToken(user.email);
    await request(app).post("/api/auth/logout").set("Cookie", `access_token=${token}`);
    const res = await me(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
  });
});

describe("GET /api/auth/me và requireAuth với DB (US-04, BR-18, D-1)", () => {
  it("TC-080: trả đúng 9 khoá công khai", async () => {
    const user = await createUser();
    const res = await me(await loginToken(user.email));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual([
      "avatarUrl",
      "birthDate",
      "coverUrl",
      "email",
      "gender",
      "id",
      "name",
      "phone",
      "role",
    ]);
    expectNoSecrets(res.body);
  });

  it("TC-089 (bắt buộc): tài khoản bị xoá → 401 SESSION_EXPIRED và xoá cookie", async () => {
    const user = await createUser();
    const token = await loginToken(user.email);
    await prisma.user.delete({ where: { id: user.id } });
    const res = await me(token);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(SESSION_EXPIRED);
    expect(accessCookie(res)).toMatch(/^access_token=;.*Expires=Thu, 01 Jan 1970/);
  });

  it("TC-090: tài khoản bị xoá gọi POST /api/bookings → 401, không 500, không tạo đơn", async () => {
    const user = await createUser();
    const token = await loginToken(user.email);
    await prisma.user.delete({ where: { id: user.id } });
    const before = await prisma.booking.count();
    const res = await postBooking(token);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(SESSION_EXPIRED);
    expect(await prisma.booking.count()).toBe(before);
  });

  it("TC-091 (D-1): đổi vai trò CUSTOMER → STAFF có hiệu lực ngay với cookie cũ", async () => {
    const user = await createUser();
    const token = await loginToken(user.email);
    await prisma.user.update({ where: { id: user.id }, data: { role: Role.STAFF } });
    expect((await me(token)).body.data.role).toBe("STAFF");
    const res = await postBooking(token);
    expect(res.status).toBe(403);
    expect(res.body).toEqual(FORBIDDEN);
  });

  it("TC-093: đổi họ tên trong DB → /me trả tên mới", async () => {
    const user = await createUser();
    const token = await loginToken(user.email);
    await prisma.user.update({ where: { id: user.id }, data: { name: "Tên mới" } });
    expect((await me(token)).body.data.name).toBe("Tên mới");
  });
});

describe("Phân quyền POST /api/bookings (US-05, BR-15)", () => {
  it.each([Role.STAFF, Role.ADMIN])(
    "TC-101 / TC-102: %s đặt sân → 403, số đơn không đổi",
    async (role) => {
      const user = await createUser({ role });
      const token = await loginToken(user.email);
      const before = await prisma.booking.count();
      const res = await postBooking(token);
      expect(res.status).toBe(403);
      expect(res.body).toEqual(FORBIDDEN);
      expect(await prisma.booking.count()).toBe(before);
    },
  );

  it("TC-103: khách gửi body {} → 400 (qua requireAuth + requireRole, dừng ở validate)", async () => {
    const user = await createUser();
    const res = await postBooking(await loginToken(user.email), {});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("TC-104: STAFF gửi body {} → 403 (kiểm tra quyền trước validate)", async () => {
    const user = await createUser({ role: Role.STAFF });
    const res = await postBooking(await loginToken(user.email), {});
    expect(res.status).toBe(403);
  });
});

// people TC-070, TC-071, TC-072 (BR-08, Q4, ADR-0012): tài khoản ngừng hoạt động
describe("Đăng nhập / đăng ký với tài khoản ngừng hoạt động (people BR-08)", () => {
  const DISABLED = {
    error: {
      code: "ACCOUNT_DISABLED",
      message: "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân",
    },
  };
  const disabledUser = async (role: Role = Role.CUSTOMER) => {
    const u = await createUser({ role });
    return prisma.user.update({ where: { id: u.id }, data: { isActive: false } });
  };

  it("people TC-070: đúng mật khẩu → 403 không cookie; sai / không tồn tại → 401 câu chung; bcrypt 1 lần", async () => {
    const kn = await disabledUser();
    const nv3 = await disabledUser(Role.STAFF);
    const compare = vi.spyOn(bcrypt, "compare");
    try {
      for (const email of [kn.email, kn.email.toUpperCase(), nv3.email]) {
        compare.mockClear();
        const res = await login(email);
        expect(res.status).toBe(403);
        expect(res.body).toEqual(DISABLED);
        expect(res.body).not.toHaveProperty("data");
        expect(accessCookie(res)).toBeUndefined();
        expect(compare).toHaveBeenCalledTimes(1);
      }
      for (const [email, password] of [
        [kn.email, "sai12345"],
        [uniqueEmail("none"), TEST_PASSWORD],
      ] as const) {
        compare.mockClear();
        const res = await login(email, password);
        expect(res.status).toBe(401);
        expect(res.body).toEqual(INVALID_CREDENTIALS);
        expect(compare).toHaveBeenCalledTimes(1);
      }
    } finally {
      compare.mockRestore();
    }
  });

  it("people TC-071: 403 ACCOUNT_DISABLED bị đếm vào giới hạn đăng nhập sai (10 / 15 phút / IP)", async () => {
    const kn = await disabledUser();
    const ka = await createUser();
    // Limiter đăng nhập THẬT (cấu hình LOGIN_LIMIT, skipSuccessfulRequests) với hạn mức production 10
    const loginApp = () => {
      const a = express();
      a.use(express.json());
      a.use(cookieParser());
      a.post(
        "/login",
        createRateLimiter({ ...LOGIN_LIMIT, limit: 10, skipSuccessfulRequests: true }),
        validate(loginSchema),
        authController.login,
      );
      a.use(errorHandler);
      return a;
    };
    const send = (a: express.Express, email: string) =>
      request(a).post("/login").send({ email, password: TEST_PASSWORD });

    const a1 = loginApp();
    for (let i = 0; i < 10; i++) expect((await send(a1, kn.email)).status).toBe(403);
    expect((await send(a1, ka.email)).status).toBe(429);

    // Đối chứng: lần thành công không bị đếm
    const a2 = loginApp();
    for (let i = 0; i < 9; i++) expect((await send(a2, kn.email)).status).toBe(403);
    const ok = await send(a2, ka.email);
    expect(ok.status).toBe(200);
    tokenOf(ok);
    expect((await send(a2, kn.email)).status).toBe(403);
    expect((await send(a2, kn.email)).status).toBe(429);
  });

  it("people TC-072: đăng ký bằng email tài khoản ngừng (cả viết hoa) → 409, tài khoản không đổi", async () => {
    const kn = await disabledUser();
    for (const email of [kn.email, kn.email.toUpperCase()]) {
      const res = await register(registerBody({ email }));
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual({ code: "EMAIL_TAKEN", message: "Email này đã được sử dụng" });
    }
    const after = await prisma.user.findUniqueOrThrow({ where: { id: kn.id } });
    expect(after).toEqual(kn);
  });
});

// Đặt cuối file: chạy sau mọi test khác trong file (Vitest chạy tuần tự theo thứ tự khai báo).
describe("Không log bí mật (TC-115, BR-05)", () => {
  it("không lần log nào chứa mật khẩu test, token hay chuỗi băm", () => {
    const logged = [
      ...logs.lines,
      consoleSpies
        .flatMap((spy) => spy.mock.calls)
        .map((args) =>
          args.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))),
        )
        .join("\n"),
    ].join("\n");
    expect(logged).not.toContain(TEST_PASSWORD);
    for (const token of seenTokens) expect(logged).not.toContain(token);
    expect(logged).not.toMatch(/\$2[aby]\$/);
  });
});
