import bcrypt from "bcryptjs";
import { env } from "../../config/env";
import { Prisma } from "../../generated/prisma/client";
import { SessionRevokeReason } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import { emailSet, isDemoAccount } from "../../lib/demoViewer";
import { hub } from "../../lib/realtime/hub";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isTrue } from "../../lib/rawSql";
import { SEED_ACCOUNT_EMAILS } from "../../lib/seedAccounts";
import { revokeUserSessions } from "../../lib/sessions/sessions";
import { revokeAllTokens } from "../mcp/mcpTokens.service";
import { notify } from "../notifications/notify";
import type { ResetPasswordInput } from "./auth.schema";
import { BCRYPT_ROUNDS } from "./auth.service";
import { dummyVerify, generateCode, hashCode, hashMatches } from "./passwordReset.code";

// Quên mật khẩu bằng mã OTP (forgot-password-otp design 2.1, 2.2; ADR-0031).
// Hằng số nghiệp vụ nằm trong code (BR-03, BR-04, BR-06), không phải biến môi trường.
export const CODE_TTL_MINUTES = 10;
export const MAX_FAILED_ATTEMPTS = 5;
export const COOLDOWN_SECONDS = 60;
export const MAX_CODES_PER_HOUR = 5;

// Một mã lỗi cho MỌI lý do thất bại liên quan tới mã / tài khoản (BR-05b, AC-02.3)
export const invalidResetCode = () =>
  new AppError(
    400,
    "INVALID_RESET_CODE",
    "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới",
  );

type SkipReason = "no_account" | "inactive" | "demo" | "cooldown" | "hourly_limit";

export type RequestOutcome =
  | { result: "created"; userId: number }
  | { result: "skipped"; reason: SkipReason; userId?: number };

// Tài khoản demo: cùng điều kiện với demoGuard. Đọc env lúc gọi (không chốt lúc nạp module).
const isDemo = (user: { email: string; role: Parameters<typeof isDemoAccount>[0]["role"] }) =>
  isDemoAccount(user, emailSet(env.DEMO_READONLY_EMAILS), emailSet(SEED_ACCOUNT_EMAILS));

// Việc nền của POST /forgot-password (chạy SAU khi response 202 đã gửi, passwordReset.jobs.ts).
//   1. đọc user theo email (không khoá); không có / ngừng / demo → dừng, không tạo mã
//   2. transaction: khoá users, đếm mã trong 60 phút gần nhất + mã mới nhất; cooldown 60 giây / 5 mã → dừng
//   3. INSERT mã mới (HMAC), COMMIT; notify SAU commit (mã rõ chỉ nằm trong sự kiện). KHÔNG huỷ mã cũ:
//      mã nào chưa hết hạn, chưa dùng, chưa bị huỷ vẫn dùng được (tránh "khoá khôi phục tài khoản" khi
//      kẻ xấu spam gửi mã làm mất mã thật của chủ tài khoản)
// Mọi so sánh thời gian dùng UTC_TIMESTAMP(3) của MySQL để cùng một đồng hồ với cột DATETIME.
export const requestResetCode = async (email: string): Promise<RequestOutcome> => {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!user) return { result: "skipped", reason: "no_account" };
  if (!user.isActive) return { result: "skipped", reason: "inactive", userId: user.id };
  if (isDemo(user)) return { result: "skipped", reason: "demo", userId: user.id };

  const code = generateCode();
  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      { is_active: unknown }[]
    >`SELECT is_active FROM users WHERE id = ${user.id} FOR UPDATE`;
    if (!locked[0] || !isTrue(locked[0].is_active)) {
      return { result: "skipped", reason: "inactive", userId: user.id } as const;
    }
    const stats = await tx.$queryRaw<{ n: unknown; recent: unknown }[]>`
      SELECT COUNT(*) AS n,
             COALESCE(MAX(created_at) > UTC_TIMESTAMP(3) - INTERVAL ${COOLDOWN_SECONDS} SECOND, 0) AS recent
      FROM password_reset_codes
      WHERE user_id = ${user.id} AND created_at > UTC_TIMESTAMP(3) - INTERVAL 60 MINUTE`;
    const row = stats[0];
    if (Number(row?.n ?? 0) >= MAX_CODES_PER_HOUR) {
      return { result: "skipped", reason: "hourly_limit", userId: user.id } as const;
    }
    if (isTrue(row?.recent)) {
      return { result: "skipped", reason: "cooldown", userId: user.id } as const;
    }
    await tx.$executeRaw`
      INSERT INTO password_reset_codes (user_id, code_hash, expires_at, created_at)
      VALUES (${user.id}, ${hashCode(user.id, code)},
              UTC_TIMESTAMP(3) + INTERVAL ${CODE_TTL_MINUTES} MINUTE, UTC_TIMESTAMP(3))`;
    const inserted = await tx.$queryRaw<{ id: unknown }[]>`SELECT LAST_INSERT_ID() AS id`;
    const codeId = Number(inserted[0]?.id);
    if (!inserted[0] || !Number.isSafeInteger(codeId) || codeId <= 0) {
      throw new Error("Không đọc được id mã vừa tạo (LAST_INSERT_ID)");
    }
    return { result: "created", userId: user.id, codeId } as const;
  }, LOCKING_TX_OPTIONS);

  if (outcome.result === "skipped") return outcome;
  // Sau commit (ADR-0014): email không bao giờ cho một mã chưa lưu
  notify({ kind: "PASSWORD_RESET_CODE", userId: user.id, codeId: outcome.codeId, code });
  return { result: "created", userId: user.id };
};

type ResetOutcome = "ok" | "invalid";

// Nhánh không có tài khoản / ngừng / demo chạy một transaction GIẢ cùng hình dạng với nhánh thật
// (khoá users rồi khoá password_reset_codes, id = 0 không tồn tại), để thời gian không lộ email có tồn tại.
const fakeResetTransaction = async (code: string): Promise<void> => {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT is_active FROM users WHERE id = 0 FOR UPDATE`;
    await tx.$queryRaw`
      SELECT id, code_hash FROM password_reset_codes
      WHERE user_id = 0 AND used_at IS NULL AND revoked_at IS NULL
        AND expires_at > UTC_TIMESTAMP(3)
      ORDER BY id DESC FOR UPDATE`;
    dummyVerify(code);
  }, LOCKING_TX_OPTIONS);
};

// POST /reset-password. Mọi nhánh thất bại cùng một lỗi INVALID_RESET_CODE và cùng chi phí (bcrypt +
// HMAC), không phân biệt được: email không có tài khoản, demo, ngừng, không có mã, mã sai.
export const resetPassword = async (input: ResetPasswordInput): Promise<void> => {
  // bcrypt LUÔN chạy, TRƯỚC transaction: không giữ khoá ~70 ms, và các nhánh gần thời gian nhau hơn
  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);

  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!user || !user.isActive || isDemo(user)) {
    await fakeResetTransaction(input.code);
    throw invalidResetCode();
  }

  // Thứ tự khoá: users → password_reset_codes → mcp_tokens → sessions (design mục 5)
  const outcome: ResetOutcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      { is_active: unknown }[]
    >`SELECT is_active FROM users WHERE id = ${user.id} FOR UPDATE`;
    if (!locked[0] || !isTrue(locked[0].is_active)) {
      dummyVerify(input.code);
      return "invalid";
    }
    // Mọi mã còn hiệu lực của tài khoản (có thể nhiều mã: gửi mã mới không huỷ mã cũ), khoá từng dòng
    const codes = await tx.$queryRaw<{ id: unknown; code_hash: string }[]>`
      SELECT id, code_hash FROM password_reset_codes
      WHERE user_id = ${user.id} AND used_at IS NULL AND revoked_at IS NULL
        AND expires_at > UTC_TIMESTAMP(3)
      ORDER BY id DESC FOR UPDATE`;
    if (codes.length === 0) {
      dummyVerify(input.code);
      return "invalid";
    }
    // HMAC của mã nhập tính MỘT lần, so với TẤT CẢ mã (không dừng sớm: thời gian không lộ mã thứ mấy khớp)
    const computed = hashCode(user.id, input.code);
    let matchedId: number | null = null;
    for (const row of codes) {
      if (hashMatches(computed, row.code_hash) && matchedId === null) {
        matchedId = Number(row.id);
      }
    }
    if (matchedId === null) {
      // Đếm sai theo TÀI KHOẢN: một lần sai tăng failed_attempts của MỌI mã còn hiệu lực; mã nào đủ 5 lần
      // thì huỷ. MySQL gán các cột trong SET từ TRÁI sang PHẢI: `failed_attempts` trong IF đã là giá trị
      // MỚI (viết `+ 1` ở đây là sai: huỷ ngay từ lần sai thứ 4). COMMIT (không ném lỗi trong callback):
      // số lần sai phải được lưu.
      await tx.$executeRaw`
        UPDATE password_reset_codes
        SET failed_attempts = failed_attempts + 1,
            revoked_at = IF(failed_attempts >= ${MAX_FAILED_ATTEMPTS}, UTC_TIMESTAMP(3), NULL)
        WHERE id IN (${Prisma.join(codes.map((row) => Number(row.id)))})`;
      return "invalid";
    }
    const codeId = matchedId;

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    await revokeAllTokens(tx, user.id);
    // ADR-0030: KHÔNG có `except` – phiên đang mở trên chính trình duyệt này cũng bị thu hồi (BR-10)
    await revokeUserSessions(tx, user.id, { reason: SessionRevokeReason.PASSWORD_CHANGED });
    await tx.$executeRaw`UPDATE password_reset_codes SET used_at = UTC_TIMESTAMP(3) WHERE id = ${codeId}`;
    // Huỷ mọi mã còn lại của tài khoản (đã đặt lại xong thì các mã khác không còn ý nghĩa)
    await tx.$executeRaw`
      UPDATE password_reset_codes SET revoked_at = UTC_TIMESTAMP(3)
      WHERE user_id = ${user.id} AND id <> ${codeId} AND used_at IS NULL AND revoked_at IS NULL`;
    return "ok";
  }, LOCKING_TX_OPTIONS);

  if (outcome === "invalid") throw invalidResetCode();

  // Sau commit: đóng luồng SSE, gửi email "đã đổi mật khẩu". Không reset bộ đếm đăng nhập sai (BR-10).
  hub.closeUserSessions(user.id);
  notify({ kind: "PASSWORD_CHANGED", userId: user.id, changedAt: new Date() });
};
