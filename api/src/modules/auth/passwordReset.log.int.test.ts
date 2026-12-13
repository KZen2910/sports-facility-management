import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { logger, captureLogs, type LogCapture } from "../../lib/logger";
import { createHttpLogger } from "../../lib/httpLogger";
import { setErrorReporter } from "../../lib/errorReporter";
import { prisma } from "../../lib/prisma";
import { createRateLimiter } from "../../middlewares/rateLimit";
import { errorHandler } from "../../middlewares/errorHandler";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { outbox, resetMail } from "../../../test/emailFixtures";
import {
  NEW_PASSWORD,
  OLD_PASSWORD,
  codeSentTo,
  mkAccount,
  postReset,
  requestCodeAndWait,
  resetBody,
} from "../../../test/passwordResetFixtures";
import { FORGOT_PASSWORD_LIMIT, RESET_PASSWORD_LIMIT } from "./auth.rateLimit";
import { createAuthRouter } from "./auth.routes";
import { drainPasswordResetJobs } from "./passwordReset.jobs";

// forgot-password-otp: log và Sentry không lộ mã, email đầy đủ, mật khẩu (BR-05d). TC-1062..TC-1064.

let logs: LogCapture;

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetMail();
  logs = captureLogs();
});

afterEach(() => {
  logs.stop();
  setErrorReporter(undefined);
  vi.restoreAllMocks();
});

afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("log", () => {
  it("TC-1062: chạy cả luồng → log không có mã đã dùng, email đầy đủ, mật khẩu; có event passwordReset.request", async () => {
    const real = await mkAccount();
    const stranger = "nguoi-la-chua-dang-ky@test.local";
    await requestCodeAndWait(real.email);
    await requestCodeAndWait(stranger);
    const code = codeSentTo(real.email) ?? "";
    expect(code).toMatch(/^\d{6}$/);
    const wrong = code === "000001" ? "000002" : "000001";
    await postReset(resetBody(real.email, wrong));
    const ok = await postReset(resetBody(real.email, code));
    expect(ok.status).toBe(204);
    await drainPasswordResetJobs();
    expect(outbox().length).toBeGreaterThanOrEqual(2);

    const written = logs.lines.join("\n");
    for (const secret of [code, wrong, real.email, stranger, NEW_PASSWORD, OLD_PASSWORD]) {
      expect(written, secret).not.toContain(secret);
    }

    const requests = logs
      .entries()
      .map((e) => e as Record<string, unknown>)
      .filter((e) => e["event"] === "passwordReset.request");
    expect(requests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ result: "created", userId: real.id }),
        expect.objectContaining({ result: "skipped", reason: "no_account" }),
      ]),
    );
    // Dòng bỏ qua do không có tài khoản không có userId
    const noAccount = requests.find((e) => e["reason"] === "no_account");
    expect(noAccount).not.toHaveProperty("userId");
  });

  it("TC-1063: lỗi ngoài dự kiến trong việc nền → payload gửi Sentry không có email, mã, body", async () => {
    const user = await mkAccount();
    const reported: unknown[] = [];
    setErrorReporter((err) => reported.push(err));
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      new Error(`lỗi với ${user.email} và mã 654321`),
    );
    const res = await request(app).post("/api/auth/forgot-password").send({ email: user.email });
    expect(res.status).toBe(202);
    await drainPasswordResetJobs();
    expect(reported).toHaveLength(1);
    const payload =
      reported[0] instanceof Error ? `${reported[0].message}\n${reported[0].stack}` : "";
    expect(payload).toContain("passwordReset.request");
    expect(payload).not.toContain(user.email);
    expect(payload).not.toContain("654321");
  });

  it("TC-1064: log request 400 và 429 ở hai route không ghi body (email, mật khẩu, mã)", async () => {
    const a = express();
    a.use(createHttpLogger(logger));
    a.use(express.json());
    a.use(cookieParser());
    a.use(
      "/api/auth",
      createAuthRouter({
        forgotLimiter: createRateLimiter({ ...FORGOT_PASSWORD_LIMIT, limit: 1 }),
        resetLimiter: createRateLimiter({ ...RESET_PASSWORD_LIMIT, limit: 1 }),
      }),
    );
    a.use(errorHandler);
    const email = "dang-gui-body@test.local";
    const secret = "Matkhau2099";
    for (let i = 0; i < 2; i++) {
      // lần 1: 400 sai dữ liệu; lần 2: 429
      await request(a).post("/api/auth/forgot-password").send({ email, role: "ADMIN" });
      await request(a)
        .post("/api/auth/reset-password")
        .send({ email, code: "999111", newPassword: secret, confirmPassword: "khac" });
    }
    const written = logs.lines.join("\n");
    expect(written).toContain("/api/auth/forgot-password");
    for (const value of [email, secret, "999111"]) expect(written).not.toContain(value);
  });
});
