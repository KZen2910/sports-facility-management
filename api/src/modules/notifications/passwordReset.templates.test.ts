import { describe, expect, it } from "vitest";
import { createRecipientGuard } from "./recipientGuard";
import { renderEmail } from "./templates/render";
import type { EmailData, Recipient } from "./templates/types";

// forgot-password-otp BE-6 (không cần DB): mẫu thư và hạng hạn mức security. TC-1049..TC-1051, TC-1054, TC-1056.

const recipient: Recipient = { email: "an@test.local", userId: 7, isActive: true, prefs: null };
const ctx = { webUrl: "http://localhost:3000" };
const CODE = "048213";

const otp = () =>
  renderEmail(
    {
      kind: "PASSWORD_RESET_CODE",
      recipient,
      code: CODE,
      expiresAt: new Date("2026-12-13T10:00:00Z"),
    } satisfies EmailData,
    ctx,
  );
const changed = () =>
  renderEmail(
    {
      kind: "PASSWORD_CHANGED",
      recipient,
      changedAt: new Date("2026-12-13T10:05:00Z"),
    } satisfies EmailData,
    ctx,
  );

describe("thư OTP (BR-09)", () => {
  it("TC-1049: tiêu đề cố định, KHÔNG chứa mã; HTML + text có đủ câu theo yêu cầu, giờ VN", () => {
    const mail = otp();
    expect(mail.subject).toBe("Mã đặt lại mật khẩu");
    expect(mail.subject).not.toContain(CODE);
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("Chào bạn,");
      expect(body).toContain(CODE);
      expect(body).toContain("Mã có hiệu lực 10 phút, đến 17:00 13/12/2026");
      expect(body).toContain("Không chia sẻ mã này cho bất kỳ ai, kể cả nhân viên sân");
      expect(body).toContain("Nếu bạn không yêu cầu, hãy bỏ qua email này");
    }
    expect(mail.text).toContain(`Mã xác nhận: ${CODE}`);
  });

  it("TC-1050: không có URL nào (không link chứa mã, không link đăng nhập tự động)", () => {
    const mail = otp();
    expect(mail.html).not.toMatch(/href=/i);
    expect(mail.html).not.toMatch(/https?:\/\//);
    expect(mail.text).not.toMatch(/https?:\/\//);
  });
});

describe("thư 'đã thay đổi mật khẩu' (BR-11)", () => {
  it("TC-1051: tiêu đề, thời điểm dd/MM/yyyy HH:mm giờ VN, câu cảnh báo; không mật khẩu, mã, link", () => {
    const mail = changed();
    expect(mail.subject).toBe("Mật khẩu của bạn đã được thay đổi");
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("13/12/2026 17:05");
      expect(body).toContain(
        "Nếu không phải bạn, hãy dùng Quên mật khẩu để đặt lại ngay và liên hệ sân",
      );
    }
    expect(mail.html).not.toMatch(/href=/i);
    expect(mail.text).not.toMatch(/https?:\/\//);
  });
});

describe("recipientGuard – hạng security", () => {
  const sec = (accountId = 7) => ({ accountId, quota: "security" as const });

  it("TC-1054: không bị hạn 20 / người nhận và 10 / tài khoản, và không tính vào chúng", () => {
    const guard = createRecipientGuard({
      nodeEnv: "test",
      limit: 1,
      accountLimit: 1,
      globalLimit: 100,
    });
    for (let i = 0; i < 5; i++) expect(guard.admit("an@test.local", sec())).toEqual({ ok: true });
    // Không tính vào (b), (e): thư khách đầu tiên vẫn qua
    expect(guard.admit("an@test.local", { accountId: 7, quota: "customer" })).toEqual({ ok: true });
    expect(guard.admit("an@test.local", { accountId: 7, quota: "customer" }).ok).toBe(false);
    // Đã chạm (b), (e) thì security vẫn qua
    expect(guard.admit("an@test.local", sec())).toEqual({ ok: true });
  });

  it("TC-1054: CÓ tính hạn mức tổng; hết thì global_limit", () => {
    const guard = createRecipientGuard({
      nodeEnv: "test",
      globalLimit: 2,
      warnGlobalLimit: () => {},
    });
    expect(guard.admit("a@test.local", sec(1))).toEqual({ ok: true });
    expect(guard.admit("b@test.local", sec(2))).toEqual({ ok: true });
    expect(guard.admit("c@test.local", sec(3))).toEqual({ ok: false, reason: "global_limit" });
    // Thư khách cũng bị chặn vì tổng đã cạn
    expect(guard.admit("d@test.local", { accountId: 4, quota: "customer" })).toEqual({
      ok: false,
      reason: "global_limit",
    });
  });

  it("TC-1056: production chặn tên miền demo.local; định dạng sai bị chặn", () => {
    const prod = createRecipientGuard({ nodeEnv: "production", globalLimit: 100 });
    expect(prod.admit("x@demo.local", sec())).toEqual({ ok: false, reason: "demo_domain" });
    expect(prod.admit("x@sub.demo.local", sec())).toEqual({ ok: false, reason: "demo_domain" });
    expect(prod.admit("x@gmail.com", sec())).toEqual({ ok: true });
    expect(prod.admit("a b@x.vn", sec())).toEqual({ ok: false, reason: "invalid_recipient" });
    const dev = createRecipientGuard({ nodeEnv: "test", globalLimit: 100 });
    expect(dev.admit("x@demo.local", sec())).toEqual({ ok: true });
  });
});
