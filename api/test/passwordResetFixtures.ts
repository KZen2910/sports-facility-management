import bcrypt from "bcryptjs";
import request from "supertest";
import { app } from "../src/app";
import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { hashCode } from "../src/modules/auth/passwordReset.code";
import { drainPasswordResetJobs } from "../src/modules/auth/passwordReset.jobs";
import { outbox } from "./emailFixtures";
import { uniqueEmail } from "./db";

// Dữ liệu dùng chung cho test forgot-password-otp (test-cases.md). Mã OTP, mật khẩu đều SINH / CHỌN
// TRONG TEST, không phải secret thật. Mọi mốc thời gian chỉnh trực tiếp trong DB bằng UTC_TIMESTAMP(3)
// (cùng đồng hồ với service), nên test không cần giả Date.

export const OLD_PASSWORD = "Matkhau2025";
export const NEW_PASSWORD = "Matkhau2026";

let oldHash: Promise<string> | undefined;

export const mkAccount = async (
  opts: { email?: string; role?: Role; isActive?: boolean; tokenVersion?: number } = {},
) => {
  oldHash ??= bcrypt.hash(OLD_PASSWORD, 4);
  return prisma.user.create({
    data: {
      email: opts.email ?? uniqueEmail("reset"),
      name: "Người quên mật khẩu",
      role: opts.role ?? Role.CUSTOMER,
      isActive: opts.isActive ?? true,
      tokenVersion: opts.tokenVersion ?? 0,
      passwordHash: await oldHash,
    },
  });
};

// Chèn thẳng một dòng mã đã biết (bản rõ do test chọn). agoSeconds: tạo cách đây bao lâu;
// expiresInSeconds: còn hiệu lực bao lâu (âm = đã hết hạn).
export const plantCode = async (
  userId: number,
  code: string,
  opts: {
    agoSeconds?: number;
    expiresInSeconds?: number;
    failedAttempts?: number;
    used?: boolean;
    revoked?: boolean;
  } = {},
): Promise<number> => {
  const ago = opts.agoSeconds ?? 0;
  const expires = opts.expiresInSeconds ?? 600;
  // LAST_INSERT_ID() chỉ đúng trên CÙNG kết nối với câu INSERT: dùng transaction
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO password_reset_codes
        (user_id, code_hash, expires_at, failed_attempts, used_at, revoked_at, created_at)
      VALUES (${userId}, ${hashCode(userId, code)},
              UTC_TIMESTAMP(3) + INTERVAL ${expires} SECOND, ${opts.failedAttempts ?? 0},
              ${opts.used ? new Date() : null}, ${opts.revoked ? new Date() : null},
              UTC_TIMESTAMP(3) - INTERVAL ${ago} SECOND)`;
    const rows = await tx.$queryRaw<{ id: unknown }[]>`SELECT LAST_INSERT_ID() AS id`;
    return Number(rows[0]?.id);
  });
};

// Lùi mốc tạo của mọi mã của user (để qua cooldown 60 giây / cửa sổ 24 giờ)
export const ageCodes = (userId: number, seconds: number) =>
  prisma.$executeRaw`
    UPDATE password_reset_codes SET created_at = created_at - INTERVAL ${seconds} SECOND
    WHERE user_id = ${userId}`;

export const codeRows = (userId: number) =>
  prisma.passwordResetCode.findMany({ where: { userId }, orderBy: { id: "asc" } });

export const activeCodeRows = async (userId: number) =>
  (await codeRows(userId)).filter(
    (r) => r.usedAt === null && r.revokedAt === null && r.expiresAt.getTime() > Date.now(),
  );

export const postForgot = (body: unknown) =>
  request(app)
    .post("/api/auth/forgot-password")
    .send(body as object);

export const postReset = (body: unknown, cookie?: string) => {
  const req = request(app).post("/api/auth/reset-password");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body as object);
};

export const resetBody = (email: string, code: string, password = NEW_PASSWORD) => ({
  email,
  code,
  newPassword: password,
  confirmPassword: password,
});

// Gửi mã rồi chờ việc nền + hàng đợi email xong
export const requestCodeAndWait = async (email: string) => {
  const res = await postForgot({ email });
  await drainPasswordResetJobs();
  return res;
};

const CODE_IN_TEXT = /Mã xác nhận: (\d{6})/;

// Mã trong thư OTP gần nhất gửi tới địa chỉ này (null nếu chưa có thư)
export const codeSentTo = (email: string): string | null => {
  const mails = outbox().filter((m) => m.to === email && m.subject === "Mã đặt lại mật khẩu");
  const last = mails[mails.length - 1];
  return last ? (CODE_IN_TEXT.exec(last.text ?? "")?.[1] ?? null) : null;
};

export const loginAs = (email: string, password: string) =>
  request(app).post("/api/auth/login").send({ email, password });
