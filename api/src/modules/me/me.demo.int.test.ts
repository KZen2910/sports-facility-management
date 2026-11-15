import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { errorHandler } from "../../middlewares/errorHandler";
import { createCustomer } from "../../../test/bookingFixtures";
import { TEST_PASSWORD, ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createPasswordLimiter } from "./me.rateLimit";
import { createMeRouter } from "./me.routes";

// Tài khoản demo chỉ đọc (review bảo mật M1, design my-account 2.9): DEMO_READONLY_EMAILS.
// Dựng app riêng với danh sách email demo vì env chỉ đọc một lần lúc khởi động. Cần MySQL test.

const READONLY = {
  error: {
    code: "DEMO_ACCOUNT_READONLY",
    message: "Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ",
  },
};
const NEW = "Matkhau2026";

const appWith = (demoReadonlyEmails: readonly string[], passwordLimiter?: RequestHandler) => {
  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use("/api/me", createMeRouter({ demoReadonlyEmails, passwordLimiter }));
  a.use(errorHandler);
  return a;
};

const send = (
  target: express.Express,
  method: "patch" | "post",
  path: string,
  cookie: string | undefined,
  body: object,
) => {
  const req = request(target)[method](path);
  if (cookie) req.set("Cookie", cookie);
  return req.send(body);
};

const pwBody = (currentPassword = TEST_PASSWORD) => ({
  currentPassword,
  newPassword: NEW,
  confirmPassword: NEW,
});

const userRow = (id: number) =>
  prisma.user.findUniqueOrThrow({
    where: { id },
    select: { passwordHash: true, tokenVersion: true, name: true, phone: true },
  });

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("DEMO_READONLY_EMAILS – tài khoản demo chỉ đọc (M1)", () => {
  it("email trong danh sách (không phân biệt hoa thường) → 403 ở PATCH /api/me và POST /api/me/password; DB không đổi", async () => {
    const demo = await createCustomer({ name: "Khách demo", phone: "0911111111" });
    const target = appWith([demo.user.email.toUpperCase()]);
    const before = await userRow(demo.user.id);

    const patch = await send(target, "patch", "/api/me", demo.cookie, { name: "Tên mới" });
    expect(patch.status).toBe(403);
    expect(patch.body).toEqual(READONLY);
    expect(patch.get("Cache-Control")).toBe("no-store");

    // Kể cả mật khẩu hiện tại đúng
    const pw = await send(target, "post", "/api/me/password", demo.cookie, pwBody());
    expect(pw.status).toBe(403);
    expect(pw.body).toEqual(READONLY);
    expect(pw.get("Set-Cookie")).toBeUndefined();

    expect(await userRow(demo.user.id)).toEqual(before);
    expect(await bcrypt.compare(TEST_PASSWORD, before.passwordHash)).toBe(true);
  });

  it("kiểm TRƯỚC validate và bcrypt: body sai → 403 (không 400); mật khẩu hiện tại sai → 403 (không 422)", async () => {
    const demo = await createCustomer();
    const target = appWith([demo.user.email]);
    const badPatch = await send(target, "patch", "/api/me", demo.cookie, { name: 1 });
    expect(badPatch.status).toBe(403);
    expect(badPatch.body).toEqual(READONLY);
    const badPw = await send(target, "post", "/api/me/password", demo.cookie, { x: 1 });
    expect(badPw.status).toBe(403);
    const wrongPw = await send(target, "post", "/api/me/password", demo.cookie, pwBody("Sai12345"));
    expect(wrongPw.status).toBe(403);
    expect(wrongPw.body).toEqual(READONLY);
  });

  it("403 không bị đếm vào giới hạn đổi mật khẩu", async () => {
    const demo = await createCustomer();
    // Hai app dùng CHUNG một limiter (1 lần sai): một app chặn demo, app kia không
    const limiter = createPasswordLimiter(1);
    const blocked = appWith([demo.user.email], limiter);
    const open = appWith([], limiter);
    for (let i = 0; i < 5; i++) {
      const res = await send(blocked, "post", "/api/me/password", demo.cookie, pwBody("Sai12345"));
      expect(res.status).toBe(403);
    }
    // Nếu 403 bị đếm thì lần sai đầu tiên ở app kia đã là 429
    expect(
      (await send(open, "post", "/api/me/password", demo.cookie, pwBody("Sai12345"))).status,
    ).toBe(422);
    expect((await send(open, "post", "/api/me/password", demo.cookie, pwBody())).status).toBe(429);
  });

  it("tài khoản khác (mọi vai trò) vẫn sửa hồ sơ, đổi mật khẩu được; không cookie → 401", async () => {
    const demo = await createCustomer();
    const target = appWith([demo.user.email]);
    for (const role of [Role.CUSTOMER, Role.STAFF, Role.ADMIN]) {
      const other = await createCustomer({ role });
      const patch = await send(target, "patch", "/api/me", other.cookie, { name: "Tên mới" });
      expect(patch.status).toBe(200);
      expect(patch.body.data.name).toBe("Tên mới");
      const pw = await send(target, "post", "/api/me/password", other.cookie, pwBody());
      expect(pw.status).toBe(204);
      expect((await userRow(other.user.id)).tokenVersion).toBe(1);
    }
    const anon = await send(target, "patch", "/api/me", undefined, { name: "Tên mới" });
    expect(anon.status).toBe(401);
  });

  it("không đặt biến (danh sách rỗng) → hành vi như cũ: tài khoản demo sửa được", async () => {
    const demo = await createCustomer();
    const target = appWith([]);
    const patch = await send(target, "patch", "/api/me", demo.cookie, { name: "Tên mới" });
    expect(patch.status).toBe(200);
    const pw = await send(target, "post", "/api/me/password", demo.cookie, pwBody());
    expect(pw.status).toBe(204);
  });
});
