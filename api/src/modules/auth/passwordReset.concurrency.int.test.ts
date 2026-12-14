import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { outbox, resetMail } from "../../../test/emailFixtures";
import {
  codeRows,
  mkAccount,
  plantCode,
  postForgot,
  postReset,
  resetBody,
} from "../../../test/passwordResetFixtures";
import { drainPasswordResetJobs } from "./passwordReset.jobs";

// forgot-password-otp: request song song (TC-995, TC-1024, TC-1025, TC-1026). Cần MySQL test.
// users FOR UPDATE xếp hàng các request cùng tài khoản.

const CODE = "384756";
const WRONG = "100000";

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetMail();
});

afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("gửi mã song song", () => {
  it("TC-995: 2 request cùng email → đúng 1 mã mới và 1 thư, cả hai đều 202", async () => {
    const user = await mkAccount();
    const [a, b] = await Promise.all([
      postForgot({ email: user.email }),
      postForgot({ email: user.email }),
    ]);
    expect([a.status, b.status]).toEqual([202, 202]);
    await drainPasswordResetJobs();
    expect(await codeRows(user.id)).toHaveLength(1);
    expect(outbox().filter((m) => m.to === user.email)).toHaveLength(1);
  });
});

describe("đặt lại song song", () => {
  it("TC-1024: 2 request cùng mã đúng → một 204, một 400; token_version +1; đúng 1 thư 'đã thay đổi'", async () => {
    const user = await mkAccount();
    const codeId = await plantCode(user.id, CODE);
    const results = await Promise.all([
      postReset(resetBody(user.email, CODE)),
      postReset(resetBody(user.email, CODE)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
    const loser = results.find((r) => r.status === 400);
    expect(loser?.body.error.code).toBe("INVALID_RESET_CODE");
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.tokenVersion).toBe(user.tokenVersion + 1);
    expect(
      (await prisma.passwordResetCode.findUniqueOrThrow({ where: { id: codeId } })).usedAt,
    ).not.toBeNull();
    await drainPasswordResetJobs();
    expect(outbox().filter((m) => m.to === user.email)).toHaveLength(1);
  });

  it("TC-1106: 2 mã A, B cùng hiệu lực, 2 request song song (mỗi request một mã) → một 204, một 400; token_version +1; 1 thư", async () => {
    const user = await mkAccount();
    const a = await plantCode(user.id, "111111", { agoSeconds: 300 });
    const b = await plantCode(user.id, "222222", { agoSeconds: 10 });
    const results = await Promise.all([
      postReset(resetBody(user.email, "111111")),
      postReset(resetBody(user.email, "222222")),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
    expect(results.find((r) => r.status === 400)?.body.error.code).toBe("INVALID_RESET_CODE");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).tokenVersion).toBe(
      user.tokenVersion + 1,
    );
    const rows = await prisma.passwordResetCode.findMany({ where: { id: { in: [a, b] } } });
    expect(rows.filter((r) => r.usedAt !== null)).toHaveLength(1);
    expect(rows.filter((r) => r.revokedAt !== null)).toHaveLength(1);
    await drainPasswordResetJobs();
    expect(outbox().filter((m) => m.to === user.email)).toHaveLength(1);
  });

  it("TC-1025: 10 request cùng mã SAI → failed_attempts dừng ở 5, mã bị huỷ, mọi request 400", async () => {
    const user = await mkAccount();
    const codeId = await plantCode(user.id, CODE);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => postReset(resetBody(user.email, WRONG))),
    );
    expect(results.every((r) => r.status === 400)).toBe(true);
    const row = await prisma.passwordResetCode.findUniqueOrThrow({ where: { id: codeId } });
    expect(row.failedAttempts).toBe(5);
    expect(row.revokedAt).not.toBeNull();
  });

  it("TC-1026: 1 request đúng + 5 request sai song song → kết quả nhất quán, không bao giờ vừa dùng vừa huỷ", async () => {
    for (let round = 0; round < 4; round++) {
      const user = await mkAccount();
      const codeId = await plantCode(user.id, CODE);
      const all = await Promise.all([
        postReset(resetBody(user.email, CODE)),
        ...Array.from({ length: 5 }, () => postReset(resetBody(user.email, WRONG))),
      ]);
      const ok = all.filter((r) => r.status === 204);
      const row = await prisma.passwordResetCode.findUniqueOrThrow({ where: { id: codeId } });
      const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(ok.length).toBeLessThanOrEqual(1);
      expect(all.every((r) => r.status === 204 || r.status === 400)).toBe(true);
      if (ok.length === 1) {
        // Đúng giành khoá trước khi đủ 5 lần sai: mã đã dùng, không bị huỷ
        expect(row.usedAt).not.toBeNull();
        expect(row.revokedAt).toBeNull();
        expect(row.failedAttempts).toBeLessThanOrEqual(4);
        expect(after.tokenVersion).toBe(user.tokenVersion + 1);
      } else {
        // 5 lần sai xử lý xong trước: mã bị huỷ, mật khẩu không đổi
        expect(row.usedAt).toBeNull();
        expect(row.revokedAt).not.toBeNull();
        expect(row.failedAttempts).toBe(5);
        expect(after.passwordHash).toBe(user.passwordHash);
      }
    }
  });
});
