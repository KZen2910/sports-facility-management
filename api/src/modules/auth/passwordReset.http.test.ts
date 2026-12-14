import { readFileSync } from "node:fs";
import { join } from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { errorHandler } from "../../middlewares/errorHandler";
import { FORGOT_PASSWORD_LIMIT, RESET_PASSWORD_LIMIT } from "./auth.rateLimit";
import { createAuthRouter } from "./auth.routes";

// forgot-password-otp BE-5, BE-9: thứ tự middleware (limiter → validate → controller), rate limit riêng
// từng route, 400 sai dữ liệu. KHÔNG chạm DB: việc nền và service đặt lại bị thay bằng mock.
// TC-991, TC-992, TC-1040..TC-1048, TC-1064.

const mocks = vi.hoisted(() => ({
  scheduleCodeRequest: vi.fn<(email: string) => void>(),
  resetPassword: vi.fn<(input: unknown) => Promise<void>>(),
}));
vi.mock("./passwordReset.jobs", () => ({ scheduleCodeRequest: mocks.scheduleCodeRequest }));
vi.mock("./passwordReset.service", () => ({ resetPassword: mocks.resetPassword }));

const TOO_MANY = {
  error: {
    code: "TOO_MANY_REQUESTS",
    message: "Bạn thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
  },
};

const appWith = (forgotLimit: number, resetLimit: number) => {
  const a = express();
  a.set("trust proxy", 1);
  a.use(express.json({ limit: "100kb" }));
  a.use(cookieParser());
  a.use(
    "/api/auth",
    createAuthRouter({
      forgotLimiter: createRateLimiter({ ...FORGOT_PASSWORD_LIMIT, limit: forgotLimit }),
      resetLimiter: createRateLimiter({ ...RESET_PASSWORD_LIMIT, limit: resetLimit }),
    }),
  );
  a.use(errorHandler);
  return a;
};

const goodForgot = { email: "an@test.local" };
const goodReset = {
  email: "an@test.local",
  code: "123456",
  newPassword: "Matkhau2026",
  confirmPassword: "Matkhau2026",
};
const fromIp = (req: request.Test, ip: string) => req.set("X-Forwarded-For", ip);

beforeEach(() => {
  mocks.scheduleCodeRequest.mockReset();
  mocks.resetPassword.mockReset();
  mocks.resetPassword.mockResolvedValue(undefined);
});

describe("POST /api/auth/forgot-password – dữ liệu", () => {
  const app = appWith(1000, 1000);
  const post = (body?: unknown) =>
    request(app)
      .post("/api/auth/forgot-password")
      .send(body as object);

  it("TC-984: 202 { accepted: true }, no-store, gọi việc nền với email đã chuẩn hoá", async () => {
    const res = await post({ email: " An@Test.LOCAL " });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { accepted: true } });
    expect(res.get("Cache-Control")).toBe("no-store");
    expect(mocks.scheduleCodeRequest).toHaveBeenCalledExactlyOnceWith("an@test.local");
  });

  it("TC-991: thiếu email, rỗng, sai định dạng, quá dài, trường lạ, body không phải JSON → 400 BAD_REQUEST", async () => {
    const tooLong = `${"a".repeat(190)}@x.vn`;
    const bodies: unknown[] = [
      {},
      { email: "" },
      { email: "abc" },
      { email: tooLong },
      { email: "an@test.local", role: "ADMIN" },
      { email: 123 },
      [],
    ];
    for (const body of bodies) {
      const res = await post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    const notJson = await request(app)
      .post("/api/auth/forgot-password")
      .set("Content-Type", "application/json")
      .send("{email:");
    expect(notJson.status).toBe(400);
    expect(notJson.body.error.code).toBe("BAD_REQUEST");
    expect(mocks.scheduleCodeRequest).not.toHaveBeenCalled();
  });

  it("TC-991: câu lỗi theo từng trường", async () => {
    const empty = await post({ email: "" });
    expect(empty.body.error.details).toEqual([{ field: "email", message: "Vui lòng nhập email" }]);
    const bad = await post({ email: "abc" });
    expect(bad.body.error.details).toEqual([{ field: "email", message: "Email không hợp lệ" }]);
  });

  it("TC-992: email đúng 191 ký tự → 202", async () => {
    const email = `${"a".repeat(191 - "@test.local".length)}@test.local`;
    const res = await post({ email });
    expect(res.status).toBe(202);
    expect(mocks.scheduleCodeRequest).toHaveBeenCalledWith(email);
  });
});

describe("POST /api/auth/reset-password – dữ liệu", () => {
  const app = appWith(1000, 1000);
  const post = (body?: unknown) =>
    request(app)
      .post("/api/auth/reset-password")
      .send(body as object);

  it("TC-1001: hợp lệ → 204 không body, xoá cookie đăng nhập, service nhận dữ liệu đã chuẩn hoá", async () => {
    const res = await post({ ...goodReset, email: " AN@test.local", code: "123-456" });
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    const cookies = res.get("Set-Cookie") ?? [];
    expect(
      cookies.some((c) => /^access_token=;/.test(c) && /Expires=Thu, 01 Jan 1970/.test(c)),
    ).toBe(true);
    expect(mocks.resetPassword).toHaveBeenCalledWith({ ...goodReset, code: "123456" });
  });

  it("TC-1015, TC-1016: sai dữ liệu → 400 BAD_REQUEST, KHÔNG gọi service (không tính lần sai mã)", async () => {
    const bad: Array<[object, string, string]> = [
      [{ ...goodReset, code: "12345" }, "code", "Mã xác nhận gồm 6 chữ số"],
      [{ ...goodReset, code: "12a456" }, "code", "Mã xác nhận gồm 6 chữ số"],
      [
        { ...goodReset, newPassword: "abc", confirmPassword: "x" },
        "newPassword",
        "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số",
      ],
      [
        { ...goodReset, confirmPassword: "Matkhau2027" },
        "confirmPassword",
        "Mật khẩu nhập lại không khớp",
      ],
    ];
    for (const [body, field, message] of bad) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(res.body.error.details).toContainEqual({ field, message });
    }
    const extra = await post({ ...goodReset, role: "ADMIN" });
    expect(extra.status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect(mocks.resetPassword).not.toHaveBeenCalled();
  });
});

describe("rate limit 5 / 15 phút / IP (BR-07)", () => {
  it("TC-1040: forgot – request 1..5 → 202, request 6 → 429 và không có việc nền", async () => {
    const app = appWith(5, 1000);
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post("/api/auth/forgot-password").send(goodForgot)).status).toBe(
        202,
      );
    }
    const sixth = await request(app).post("/api/auth/forgot-password").send(goodForgot);
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual(TOO_MANY);
    expect(mocks.scheduleCodeRequest).toHaveBeenCalledTimes(5);
  });

  it("TC-1041: reset – request 1..5 theo nội dung, request 6 → 429 và không đổi mật khẩu", async () => {
    const app = appWith(1000, 5);
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post("/api/auth/reset-password").send(goodReset)).status).toBe(
        204,
      );
    }
    const sixth = await request(app).post("/api/auth/reset-password").send(goodReset);
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual(TOO_MANY);
    expect(mocks.resetPassword).toHaveBeenCalledTimes(5);
  });

  it("TC-1042: hai bộ đếm RIÊNG – hết hạn mức forgot vẫn gọi được reset, và ngược lại", async () => {
    const app = appWith(2, 2);
    for (let i = 0; i < 2; i++)
      await request(app).post("/api/auth/forgot-password").send(goodForgot);
    expect((await request(app).post("/api/auth/forgot-password").send(goodForgot)).status).toBe(
      429,
    );
    expect((await request(app).post("/api/auth/reset-password").send(goodReset)).status).toBe(204);
    for (let i = 0; i < 1; i++) await request(app).post("/api/auth/reset-password").send(goodReset);
    expect((await request(app).post("/api/auth/reset-password").send(goodReset)).status).toBe(429);
  });

  it("TC-1043: đếm MỌI request (thành công, 400 sai dữ liệu, mã sai); request thứ 6 → 429", async () => {
    const app = appWith(1000, 5);
    const r = (body: object) => request(app).post("/api/auth/reset-password").send(body);
    expect((await r(goodReset)).status).toBe(204);
    expect((await r({})).status).toBe(400);
    mocks.resetPassword.mockRejectedValueOnce(
      Object.assign(new Error("x"), { status: 400, code: "INVALID_RESET_CODE" }),
    );
    await r(goodReset);
    expect((await r({ ...goodReset, code: "1" })).status).toBe(400);
    expect((await r(goodReset)).status).toBe(204);
    expect((await r(goodReset)).status).toBe(429);
  });

  it("TC-1044: limiter đứng TRƯỚC validate – hết hạn mức thì body sai cũng nhận 429; body sai bị đếm", async () => {
    const app = appWith(3, 3);
    for (const route of ["forgot-password", "reset-password"]) {
      for (let i = 0; i < 3; i++) {
        const res = await fromIp(request(app).post(`/api/auth/${route}`), "10.0.0.9").send({});
        expect(res.status).toBe(400);
      }
      const res = await fromIp(request(app).post(`/api/auth/${route}`), "10.0.0.9").send({});
      expect(res.status).toBe(429);
      expect(res.body).toEqual(TOO_MANY);
    }
  });

  it("TC-1045: IP khác nhau không ảnh hưởng nhau; cùng IP chung bộ đếm bất kể email", async () => {
    const app = appWith(2, 1000);
    const forgot = (ip: string, email: string) =>
      fromIp(request(app).post("/api/auth/forgot-password"), ip).send({ email });
    expect((await forgot("10.0.0.1", "a@test.local")).status).toBe(202);
    expect((await forgot("10.0.0.1", "b@test.local")).status).toBe(202);
    expect((await forgot("10.0.0.1", "c@test.local")).status).toBe(429);
    expect((await forgot("10.0.0.2", "a@test.local")).status).toBe(202);
  });

  it("TC-1048: createAuthRouter dùng limiter được truyền; thứ tự limiter → validate → controller, không requireAuth", () => {
    const router = createAuthRouter();
    const layers = (
      router as unknown as {
        stack: Array<{ route?: { path: string; stack: Array<{ name: string }> } }>;
      }
    ).stack;
    for (const path of ["/forgot-password", "/reset-password"]) {
      const route = layers.find((l) => l.route?.path === path)?.route;
      expect(route?.stack).toHaveLength(3);
      const names = route?.stack.map((s) => s.name) ?? [];
      expect(names.some((n) => /requireAuth|demoGuard/i.test(n))).toBe(false);
    }
  });

  it("TC-1047: mức chung 300 / 15 phút / IP vẫn áp lên hai route (limiter chung gắn vào /api trước /api/auth)", () => {
    const source = readFileSync(join(process.cwd(), "src", "app.ts"), "utf8");
    const globalAt = source.indexOf('"/api",\n  withMcpIpLimit(');
    const authAt = source.indexOf('app.use("/api/auth", authRouter)');
    expect(globalAt).toBeGreaterThan(-1);
    expect(authAt).toBeGreaterThan(globalAt);
    // Đường dẫn của hai route không nằm trong các nhánh được miễn mức chung
    expect(source).not.toMatch(/forgot-password|reset-password/);
  });
});
