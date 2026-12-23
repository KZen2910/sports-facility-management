import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { cleanupTestUsers, ensureTestDatabase, uniqueEmail } from "../../../test/db";
import {
  type LogSpies,
  clearLogs,
  emailLogLines,
  outbox,
  resetMail,
  spyLogs,
} from "../../../test/emailFixtures";
import { sessionCookieFor } from "../../../test/sessionFixtures";
import {
  codeSentTo,
  mkAccount,
  plantCode,
  postForgot,
  postReset,
  requestCodeAndWait,
  resetBody,
} from "../../../test/passwordResetFixtures";
import { drainPasswordResetJobs } from "../auth/passwordReset.jobs";
import { drain, getMemoryTransport, setRecipientGuardForTest } from "./dispatcher";
import { loadEmailData } from "./event.load";
import { EMAIL_GROUPS, OPTIONAL_GROUP_COLUMN } from "./emailGroups";
import { quotaOf, refOf } from "./events";
import { notify } from "./notify";
import { createRecipientGuard } from "./recipientGuard";

// forgot-password-otp BE-6 (phần cần DB): loader, dispatcher, hạng hạn mức security, nhóm email bắt buộc.
// TC-1052, TC-1053, TC-1055..TC-1059. Cần MySQL test; MemoryTransport thay SMTP.

let logs: LogSpies;

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetMail();
  // restoreAllMocks (afterEach) gỡ spy: gắn lại mỗi test
  logs = spyLogs();
  clearLogs(logs);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetMail();
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

describe("nhóm email bắt buộc (AC-04.3)", () => {
  it("TC-1052: khách tắt mọi nhóm tuỳ chọn → thư OTP và thư 'đã thay đổi' vẫn được gửi", async () => {
    const user = await mkAccount();
    await prisma.user.update({
      where: { id: user.id },
      data: { notifyBookingConfirmed: false, notifySelfCancelled: false },
    });
    await requestCodeAndWait(user.email);
    const code = codeSentTo(user.email) ?? "";
    expect(code).toMatch(/^\d{6}$/);
    expect((await postReset(resetBody(user.email, code))).status).toBe(204);
    await drainPasswordResetJobs();
    expect(outbox().map((m) => m.subject)).toEqual([
      "Mã đặt lại mật khẩu",
      "Mật khẩu của bạn đã được thay đổi",
    ]);
  });

  it("TC-1053: tab Thông báo vẫn chỉ có 3 nhóm; không có 'security'; PATCH nhóm security → 400", async () => {
    expect(EMAIL_GROUPS).toEqual(["bookingConfirmation", "selfCancellation", "venueChanges"]);
    expect(Object.keys(OPTIONAL_GROUP_COLUMN)).toEqual(["bookingConfirmation", "selfCancellation"]);
    const user = await mkAccount();
    const cookie = await sessionCookieFor(user);
    const list = await request(app).get("/api/me/notification-preferences").set("Cookie", cookie);
    expect(list.status).toBe(200);
    const keys = (list.body.data.groups as Array<{ key: string }>).map((g) => g.key);
    expect(keys).toEqual(["bookingConfirmation", "selfCancellation", "venueChanges"]);
    const patch = await request(app)
      .patch("/api/me/notification-preferences")
      .set("Cookie", cookie)
      .send({ group: "security", enabled: false });
    expect(patch.status).toBe(400);
  });
});

describe("hàng đợi, demo.local, lỗi SMTP", () => {
  it("TC-1055: hàng đợi đầy 500 việc → thư OTP bị bỏ (queue_full), client vẫn 202", async () => {
    const holder = await mkAccount();
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test", globalLimit: 10_000 }));
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    getMemoryTransport().behavior = () => gate;
    for (let i = 0; i < 500; i++) {
      notify({ kind: "PASSWORD_CHANGED", userId: holder.id, changedAt: new Date() });
    }
    // Chờ các việc nạp xong và treo ở transport
    await vi.waitFor(() => expect(getMemoryTransport().calls.length).toBeGreaterThan(0), {
      timeout: 15_000,
    });

    const user = await mkAccount();
    const res = await postForgot({ email: user.email });
    expect(res.status).toBe(202);
    await vi.waitFor(
      () =>
        expect(
          emailLogLines(logs).some(
            (l) => l.includes("kind=PASSWORD_RESET_CODE") && l.includes("reason=queue_full"),
          ),
        ).toBe(true),
      { timeout: 15_000 },
    );
    release();
    await drainPasswordResetJobs();
    expect(outbox().some((m) => m.subject === "Mã đặt lại mật khẩu")).toBe(false);
  }, 60_000);

  it("TC-1056: NODE_ENV=production + địa chỉ @demo.local → thư không gửi, response vẫn 202", async () => {
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "production", globalLimit: 200 }));
    const user = await mkAccount({
      email: uniqueEmail("seed").replace("@test.local", "@demo.local"),
    });
    const res = await requestCodeAndWait(user.email);
    expect(res.status).toBe(202);
    expect(outbox()).toHaveLength(0);
    expect(
      emailLogLines(logs).some(
        (l) => l.includes("PASSWORD_RESET_CODE") && l.includes("demo_domain"),
      ),
    ).toBe(true);
  });

  it("TC-1058: SMTP lỗi → thử lại theo chính sách email (tối đa 3 lần), không báo lỗi cho người dùng, log không có mã", async () => {
    const user = await mkAccount();
    getMemoryTransport().behavior = () => {
      throw Object.assign(new Error("smtp down"), { code: "ECONNECTION" });
    };
    const res = await postForgot({ email: user.email });
    expect(res.status).toBe(202);
    await drainPasswordResetJobs();
    expect(getMemoryTransport().calls).toHaveLength(3);
    expect(outbox()).toHaveLength(0);
    const code = /Mã xác nhận: (\d{6})/.exec(getMemoryTransport().calls[0]?.text ?? "")?.[1] ?? "";
    expect(code).toMatch(/^\d{6}$/);
    const written = emailLogLines(logs).join("\n");
    expect(written).toContain("kind=PASSWORD_RESET_CODE");
    expect(written).toContain("result=failed");
    expect(written).not.toContain(code);
    expect(written).not.toContain(user.email);
  });

  it("TC-1059: refOf = user:<id>; Message-ID, tiêu đề và log không chứa mã", async () => {
    const user = await mkAccount();
    expect(refOf({ kind: "PASSWORD_RESET_CODE", userId: user.id, codeId: 1, code: "123456" })).toBe(
      `user:${user.id}`,
    );
    expect(refOf({ kind: "PASSWORD_CHANGED", userId: user.id, changedAt: new Date() })).toBe(
      `user:${user.id}`,
    );
    await requestCodeAndWait(user.email);
    const code = codeSentTo(user.email) ?? "";
    const mail = outbox()[0];
    expect(mail?.messageId).toMatch(/^<email-password-reset-code-\d*-/);
    expect(mail?.messageId).not.toContain(code);
    expect(mail?.subject).not.toContain(code);
    const lines = emailLogLines(logs).join("\n");
    expect(lines).toContain(`ref=user:${user.id}`);
    expect(lines).not.toContain(code);
  });
});

describe("loader thư OTP (design 2.5)", () => {
  const event = (userId: number, codeId: number) =>
    ({ kind: "PASSWORD_RESET_CODE", userId, codeId, code: "246810" }) as const;

  it("TC-1057: mã còn hiệu lực → dữ liệu thư; đã dùng / bị thay / hết hạn → superseded; ngừng → not_found", async () => {
    const user = await mkAccount();
    const live = await plantCode(user.id, "246810");
    const data = await loadEmailData(event(user.id, live));
    expect(data).toMatchObject({
      kind: "PASSWORD_RESET_CODE",
      code: "246810",
      recipient: { email: user.email, prefs: null },
    });

    const used = await plantCode(user.id, "246810", { used: true });
    const replaced = await plantCode(user.id, "246810", { revoked: true });
    const expired = await plantCode(user.id, "246810", { expiresInSeconds: -1 });
    for (const id of [used, replaced, expired]) {
      expect(await loadEmailData(event(user.id, id))).toEqual({ skip: "superseded" });
    }

    const stopped = await mkAccount({ isActive: false });
    const stoppedCode = await plantCode(stopped.id, "246810");
    expect(await loadEmailData(event(stopped.id, stoppedCode))).toEqual({ skip: "not_found" });
    expect(await loadEmailData(event(user.id, 2_000_000_000))).toBeNull();
  });

  it("TC-1057: mã bị thay giữa lúc xếp hàng → dispatcher không gửi mã cũ", async () => {
    const user = await mkAccount();
    const oldId = await plantCode(user.id, "246810");
    await prisma.passwordResetCode.update({
      where: { id: oldId },
      data: { revokedAt: new Date() },
    });
    notify(event(user.id, oldId));
    await drain();
    expect(outbox()).toHaveLength(0);
    expect(emailLogLines(logs).some((l) => l.includes("reason=superseded"))).toBe(true);
  });
});

describe("hạng hạn mức security (TC-1054, TC-1056)", () => {
  it("quotaOf: OTP và 'đã thay đổi' là security", () => {
    expect(quotaOf("PASSWORD_RESET_CODE")).toBe("security");
    expect(quotaOf("PASSWORD_CHANGED")).toBe("security");
    expect(quotaOf("BOOKING_CONFIRMED")).toBe("customer");
    expect(quotaOf("BOOKING_RESCHEDULED")).toBe("admin");
  });

  it("TC-1054: khách đã dùng hết hạn mức 10 thư / tài khoản vẫn nhận được OTP (không bị / không tính 20 / 10)", async () => {
    const user = await mkAccount();
    // Hạn mức khách = 10 / tài khoản: dùng hết bằng 10 thư đặt sân giả
    const guard = createRecipientGuard({ nodeEnv: "test", accountLimit: 10, globalLimit: 200 });
    setRecipientGuardForTest(guard);
    for (let i = 0; i < 10; i++) {
      expect(guard.admit(user.email, { accountId: user.id, quota: "customer" }).ok).toBe(true);
    }
    expect(guard.admit(user.email, { accountId: user.id, quota: "customer" }).ok).toBe(false);
    for (let i = 0; i < 5; i++) {
      const res = await requestCodeAndWait(user.email);
      expect(res.status).toBe(202);
      await prisma.$executeRaw`
        UPDATE password_reset_codes SET created_at = created_at - INTERVAL 61 SECOND
        WHERE user_id = ${user.id}`;
    }
    expect(outbox().filter((m) => m.subject === "Mã đặt lại mật khẩu")).toHaveLength(5);
  });

  it("TC-1054: khi hạn mức tổng EMAIL_DAILY_LIMIT cạn → thư OTP không gửi, response vẫn 202", async () => {
    const user = await mkAccount();
    expect(env.EMAIL_DAILY_LIMIT).toBeGreaterThan(0);
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test", globalLimit: 1 }));
    const other = await mkAccount();
    const first = await requestCodeAndWait(other.email);
    expect(first.status).toBe(202);
    expect(outbox()).toHaveLength(1);
    const res = await requestCodeAndWait(user.email);
    expect(res.status).toBe(202);
    expect(outbox()).toHaveLength(1);
    expect(emailLogLines(logs).some((l) => l.includes("reason=global_limit"))).toBe(true);
  });
});
