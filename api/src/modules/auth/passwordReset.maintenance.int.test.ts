import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { captureLogs, type LogCapture } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { mkAccount, plantCode } from "../../../test/passwordResetFixtures";
import {
  PASSWORD_RESET_MAINTENANCE_INTERVAL_MS,
  PASSWORD_RESET_PURGE_BATCH,
  runPasswordResetMaintenance,
  startPasswordResetMaintenance,
} from "./passwordReset.maintenance";

// forgot-password-otp BE-10: job dọn bảng password_reset_codes (TC-1065..TC-1068). Cần MySQL test.
// Chạy tuần tự trong file này; mỗi test dùng user riêng và chỉ đếm dòng của user đó (job xoá cả dòng cũ
// của user test khác, không ảnh hưởng kết quả).

const HOUR = 3_600;
const countOf = (userId: number) => prisma.passwordResetCode.count({ where: { userId } });

beforeAll(async () => {
  await ensureTestDatabase();
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("runPasswordResetMaintenance", () => {
  it("TC-1065: xoá dòng tạo 25 giờ trước (đã dùng, đã huỷ, hết hạn)", async () => {
    const user = await mkAccount();
    await plantCode(user.id, "111111", { agoSeconds: 25 * HOUR, used: true });
    await plantCode(user.id, "222222", { agoSeconds: 25 * HOUR, revoked: true });
    await plantCode(user.id, "333333", { agoSeconds: 25 * HOUR, expiresInSeconds: -3 * HOUR });
    expect(await countOf(user.id)).toBe(3);
    const deleted = await runPasswordResetMaintenance();
    expect(deleted).toBeGreaterThanOrEqual(3);
    expect(await countOf(user.id)).toBe(0);
  });

  it("TC-1066: giữ dòng 23 giờ 59 phút (còn tính luật 5 mã / 24 giờ), xoá dòng 24 giờ 1 phút", async () => {
    const user = await mkAccount();
    await plantCode(user.id, "111111", { agoSeconds: 23 * HOUR + 59 * 60, used: true });
    await plantCode(user.id, "222222", { agoSeconds: 24 * HOUR + 60, used: true });
    await runPasswordResetMaintenance();
    const rows = await prisma.passwordResetCode.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    const ageMs = Date.now() - (rows[0]?.createdAt.getTime() ?? 0);
    expect(ageMs).toBeLessThan(24 * HOUR * 1000);
  });

  it("TC-1067: 2.500 dòng quá hạn (lô 1000) xoá hết qua nhiều lô; không đụng sessions, users", async () => {
    const user = await mkAccount();
    const session = await prisma.session.create({
      data: {
        id: "T".repeat(22),
        publicId: "U".repeat(22),
        userId: user.id,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const old = new Date(Date.now() - 26 * HOUR * 1000);
    const total = 2_500;
    expect(total).toBeGreaterThan(2 * PASSWORD_RESET_PURGE_BATCH);
    await prisma.passwordResetCode.createMany({
      data: Array.from({ length: total }, () => ({
        userId: user.id,
        codeHash: "a".repeat(64),
        expiresAt: old,
        createdAt: old,
      })),
    });
    expect(await countOf(user.id)).toBe(total);
    const deleted = await runPasswordResetMaintenance();
    expect(deleted).toBeGreaterThanOrEqual(total);
    expect(await countOf(user.id)).toBe(0);
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(1);
    expect(await prisma.session.count({ where: { id: session.id } })).toBe(1);
  });
});

describe("startPasswordResetMaintenance", () => {
  let logs: LogCapture | undefined;
  afterEach(() => logs?.stop());

  it("TC-1068: chu kỳ 30 phút; stop() dừng hẳn", async () => {
    expect(PASSWORD_RESET_MAINTENANCE_INTERVAL_MS).toBe(30 * 60 * 1000);
    vi.useFakeTimers();
    const run = vi.fn().mockResolvedValue(0);
    const job = startPasswordResetMaintenance(run, PASSWORD_RESET_MAINTENANCE_INTERVAL_MS, null);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000 - 1);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    expect(run).toHaveBeenCalledTimes(2);
    job.stop();
    await vi.advanceTimersByTimeAsync(2 * 30 * 60 * 1000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("TC-1068: lỗi DB trong lô → không crash, có log cảnh báo (chỉ tên lỗi)", async () => {
    logs = captureLogs();
    const run = vi.fn().mockRejectedValue(new Error("db hỏng email@x.vn"));
    const job = startPasswordResetMaintenance(run, 60_000, null);
    await expect(job.tick()).resolves.toBe(true);
    job.stop();
    const written = logs.lines.join("\n");
    expect(written).toContain("passwordReset.maintenance");
    expect(written).not.toContain("email@x.vn");
  });

  it("TC-1068: không chạy đồng thời hai lượt", async () => {
    let release: () => void = () => undefined;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const job = startPasswordResetMaintenance(run, 60_000, null);
    const first = job.tick();
    expect(await job.tick()).toBe(false);
    release();
    await first;
    job.stop();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("TC-1068: NODE_ENV=test không đăng ký job – chỉ server.ts khởi động và dừng job; app không nạp nó", () => {
    const server = readFileSync(join(process.cwd(), "src", "server.ts"), "utf8");
    expect(server).toContain("startPasswordResetMaintenance()");
    expect(server).toContain("passwordResetMaintenance.stop()");
    const app = readFileSync(join(process.cwd(), "src", "app.ts"), "utf8");
    expect(app).not.toMatch(/Maintenance/);
  });
});
