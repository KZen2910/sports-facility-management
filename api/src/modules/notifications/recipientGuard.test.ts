import { describe, expect, it, vi } from "vitest";
import { logGlobalLimitReached } from "./log";
import {
  ACCOUNT_LIMIT,
  GLOBAL_DAILY_LIMIT,
  GLOBAL_LIMIT_WARN_INTERVAL_MS,
  RECIPIENT_LIMIT,
  RECIPIENT_WINDOW_MS,
  createRecipientGuard,
  isValidRecipient,
  recipientKey,
} from "./recipientGuard";
import { logger } from "../../lib/logger";

// Mỗi lần gọi một tài khoản mới: các ca cũ (hạn mức người nhận / tổng) không vướng hạn mức tài
// khoản 10 / 24 giờ – ca riêng của hạn mức tài khoản truyền accountId cố định.
let nextAccount = 1;
const anyAccount = () => ({ accountId: nextAccount++, quota: "customer" as const });

// email TC-075, TC-077, TC-078, TC-044 (unit): demo.local khi production [Q-QA-09], hạn mức 20 / 24
// giờ cửa sổ trượt [Q-QA-10], kiểm định dạng địa chỉ.

describe("email TC-075 – demo.local khi production [Q-QA-09]", () => {
  const blocked = ["customer@demo.local", "KHACH2@DEMO.LOCAL", "a@sub.demo.local"];
  const allowed = ["demo.local@gmail.com", "a@demo.local.evil.com"];

  it.each(blocked)("production: %s → skipped demo_domain", (email) => {
    const guard = createRecipientGuard({ nodeEnv: "production" });
    expect(guard.admit(email, anyAccount())).toEqual({ ok: false, reason: "demo_domain" });
  });

  it.each(allowed)("production: %s vẫn gửi", (email) => {
    const guard = createRecipientGuard({ nodeEnv: "production" });
    expect(guard.admit(email, anyAccount())).toEqual({ ok: true });
  });

  it.each(["development", "test"])("%s: không bỏ qua @demo.local", (nodeEnv) => {
    const guard = createRecipientGuard({ nodeEnv });
    for (const email of [...blocked, ...allowed])
      expect(guard.admit(email, anyAccount())).toEqual({ ok: true });
  });
});

describe("email TC-077 – 20 email / người nhận / 24 giờ (cửa sổ trượt) [Q-QA-10]", () => {
  it("thư 21 → recipient_limit; 24 giờ sau thư đầu gửi lại được; người khác không ảnh hưởng", () => {
    let now = 1_000_000;
    const guard = createRecipientGuard({ nodeEnv: "development", now: () => now });
    const first = now;
    expect(RECIPIENT_LIMIT).toBe(20);
    // 20 viết thẳng (không dùng hằng số) để đột biến 20 → 21 bị bắt
    for (let i = 0; i < 20; i++) {
      expect(guard.admit(i % 2 === 0 ? "ka@test.local" : "KA@TEST.LOCAL", anyAccount())).toEqual({
        ok: true,
      });
      now += 60_000;
    }
    expect(guard.admit("Ka@Test.Local", anyAccount())).toEqual({
      ok: false,
      reason: "recipient_limit",
    });
    expect(guard.admit("kb@test.local", anyAccount())).toEqual({ ok: true });

    now = first + RECIPIENT_WINDOW_MS - 1;
    expect(guard.admit("ka@test.local", anyAccount())).toEqual({
      ok: false,
      reason: "recipient_limit",
    });
    now = first + RECIPIENT_WINDOW_MS + 1;
    expect(guard.admit("ka@test.local", anyAccount())).toEqual({ ok: true });
    // chỉ thư đầu rời cửa sổ: lần kế tiếp lại đầy
    expect(guard.admit("ka@test.local", anyAccount())).toEqual({
      ok: false,
      reason: "recipient_limit",
    });
  });

  it("reset xoá bộ đếm", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", limit: 1 });
    guard.admit("a@b.vn", anyAccount());
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: false, reason: "recipient_limit" });
    guard.reset();
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: true });
  });
});

describe("email TC-078 – việc bị skipped không tính vào hạn mức", () => {
  it("demo / invalid không tính; mỗi lần admit thành công tính đúng 1", () => {
    const guard = createRecipientGuard({ nodeEnv: "production", limit: 2 });
    // bị chặn → không tính
    expect(guard.admit("x@demo.local", anyAccount()).ok).toBe(false);
    expect(guard.admit("bad email@x.vn", anyAccount()).ok).toBe(false);
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: false, reason: "recipient_limit" });
  });
});

describe("email TC-044 – định dạng người nhận", () => {
  it.each([
    "ka@test.local\r\nBcc: evil@x.com",
    "ka@test.local\nBcc: evil@x.com",
    "ka@test.local,evil@x.com",
    '"KA" <ka@test.local>',
    "ka@@test",
    "ka@test",
    "",
  ])("%j → invalid_recipient", (email) => {
    expect(isValidRecipient(email)).toBe(false);
    const guard = createRecipientGuard({ nodeEnv: "development" });
    expect(guard.admit(email, anyAccount())).toEqual({ ok: false, reason: "invalid_recipient" });
  });

  it.each(["ka@test.local", "nguyen.an+1@gmail.com", "a-b_c@sub.example.vn"])("%s hợp lệ", (e) => {
    expect(isValidRecipient(e)).toBe(true);
  });
});

describe("email TC-073 – khoá đếm hạn mức chuẩn hoá theo hộp thư (M-2)", () => {
  it.each([
    ["An.Nguyen+spam@Gmail.com", "annguyen@gmail.com"],
    ["a.n.nguyen@googlemail.com", "annguyen@gmail.com"],
    ["annguyen+1+2@googlemail.com", "annguyen@gmail.com"],
    ["an.nguyen+x@outlook.com", "an.nguyen@outlook.com"],
    ["An.Nguyen@Example.VN", "an.nguyen@example.vn"],
    ["+tag@example.vn", "+tag@example.vn"],
    ["a.b@sub.gmail.com", "a.b@sub.gmail.com"],
  ])("%s → %s", (email, key) => {
    expect(recipientKey(email)).toBe(key);
  });

  it("các biến thể của một hộp Gmail dùng chung 20 email / 24 giờ", () => {
    const guard = createRecipientGuard({ nodeEnv: "development" });
    const variants = [
      "annguyen@gmail.com",
      "an.nguyen@gmail.com",
      "AnNguyen+a@gmail.com",
      "a.n.n.g.u.y.e.n+b@googlemail.com",
    ];
    for (let i = 0; i < 20; i++) {
      expect(guard.admit(variants[i % variants.length] ?? "", anyAccount())).toEqual({ ok: true });
    }
    expect(guard.admit("an.nguyen+new@googlemail.com", anyAccount())).toEqual({
      ok: false,
      reason: "recipient_limit",
    });
    // nhà cung cấp khác: dấu chấm là địa chỉ khác, chỉ bỏ +tag
    expect(guard.admit("an.nguyen@outlook.com", anyAccount())).toEqual({ ok: true });
  });

  it("nhà cung cấp khác: +tag chung hạn mức với địa chỉ gốc", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", limit: 2 });
    expect(guard.admit("an@example.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("an+1@example.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("an+2@example.vn", anyAccount())).toEqual({
      ok: false,
      reason: "recipient_limit",
    });
    expect(guard.admit("a.n@example.vn", anyAccount())).toEqual({ ok: true });
  });
});

describe("email TC-074 – tổng email / 24 giờ cho cả hệ thống (M-2)", () => {
  it("mặc định 200: thư 201 (người nhận khác nhau) → global_limit; 24 giờ sau gửi lại được", () => {
    let now = 5_000_000;
    const guard = createRecipientGuard({ nodeEnv: "development", now: () => now });
    const first = now;
    expect(GLOBAL_DAILY_LIMIT).toBe(200);
    // 200 viết thẳng để đột biến hằng số bị bắt
    for (let i = 0; i < 200; i++) {
      expect(guard.admit(`k${i}@test.local`, anyAccount())).toEqual({ ok: true });
      now += 1_000;
    }
    expect(guard.admit("new@test.local", anyAccount())).toEqual({
      ok: false,
      reason: "global_limit",
    });
    now = first + RECIPIENT_WINDOW_MS - 1;
    expect(guard.admit("new@test.local", anyAccount())).toEqual({
      ok: false,
      reason: "global_limit",
    });
    now = first + RECIPIENT_WINDOW_MS + 1;
    expect(guard.admit("new@test.local", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("new2@test.local", anyAccount())).toEqual({
      ok: false,
      reason: "global_limit",
    });
  });

  it("việc bị skipped (demo, invalid, recipient_limit, global_limit) không tính vào tổng", () => {
    const guard = createRecipientGuard({ nodeEnv: "production", limit: 1, globalLimit: 2 });
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: false, reason: "recipient_limit" });
    expect(guard.admit("x@demo.local", anyAccount()).ok).toBe(false);
    expect(guard.admit("bad email@x.vn", anyAccount()).ok).toBe(false);
    expect(guard.admit("c@b.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("d@b.vn", anyAccount())).toEqual({ ok: false, reason: "global_limit" });
  });

  it("reset xoá cả bộ đếm tổng", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", globalLimit: 1 });
    expect(guard.admit("a@b.vn", anyAccount())).toEqual({ ok: true });
    expect(guard.admit("b@b.vn", anyAccount())).toEqual({ ok: false, reason: "global_limit" });
    guard.reset();
    expect(guard.admit("b@b.vn", anyAccount())).toEqual({ ok: true });
  });
});

describe("email TC-079 – hạn mức tài khoản 10 / 24 giờ (M-2 bổ sung)", () => {
  it("thư 11 của cùng tài khoản (khác người nhận) → account_limit; tài khoản khác không ảnh hưởng", () => {
    let now = 9_000_000;
    const guard = createRecipientGuard({ nodeEnv: "development", now: () => now });
    const first = now;
    expect(ACCOUNT_LIMIT).toBe(10);
    const acc7 = { accountId: 7, quota: "customer" } as const;
    // 10 viết thẳng để đột biến hằng số bị bắt
    for (let i = 0; i < 10; i++) {
      expect(guard.admit(`a${i}@test.local`, acc7)).toEqual({ ok: true });
      now += 1_000;
    }
    expect(guard.admit("z@test.local", acc7)).toEqual({ ok: false, reason: "account_limit" });
    expect(guard.admit("z@test.local", { accountId: 8, quota: "customer" as const })).toEqual({
      ok: true,
    });
    now = first + RECIPIENT_WINDOW_MS + 1;
    expect(guard.admit("z2@test.local", acc7)).toEqual({ ok: true });
  });

  it("việc bị account_limit không tính vào hạn mức tổng", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", accountLimit: 1, globalLimit: 2 });
    expect(guard.admit("a@b.vn", { accountId: 1, quota: "customer" as const })).toEqual({
      ok: true,
    });
    expect(guard.admit("b@b.vn", { accountId: 1, quota: "customer" as const }).ok).toBe(false);
    expect(guard.admit("c@b.vn", { accountId: 2, quota: "customer" as const })).toEqual({
      ok: true,
    });
  });
});

describe("email TC-074b – chạm hạn mức tổng: cảnh báo người vận hành tối đa 1 lần / giờ", () => {
  it("warn 1 lần, sau 1 giờ warn lại; dòng warn không có địa chỉ", () => {
    let now = 1_000;
    const warned: number[] = [];
    const guard = createRecipientGuard({
      nodeEnv: "development",
      globalLimit: 1,
      now: () => now,
      warnGlobalLimit: (limit) => warned.push(limit),
    });
    guard.admit("a@b.vn", anyAccount());
    for (let i = 0; i < 5; i++) expect(guard.admit("x@b.vn", anyAccount()).ok).toBe(false);
    expect(warned).toEqual([1]);
    now += GLOBAL_LIMIT_WARN_INTERVAL_MS - 1;
    guard.admit("x@b.vn", anyAccount());
    expect(warned).toHaveLength(1);
    now += 1;
    guard.admit("x@b.vn", anyAccount());
    expect(warned).toHaveLength(2);
  });

  it("logGlobalLimitReached ghi logger.warn không có địa chỉ", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      logGlobalLimitReached(200);
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line).toContain("[email] global_limit reached limit=200/24h");
      expect(line).not.toContain("@");
    } finally {
      warn.mockRestore();
    }
  });
});

describe("email TC-080b – thư do Quản lý gây ra (sự kiện 5, 6, 7) không bị chặn / không bị tính", () => {
  const admin = { accountId: 1, quota: "admin" } as const;
  it("đã chạm hạn mức người nhận, tài khoản, tổng → vẫn ok; vẫn kiểm định dạng và demo.local", () => {
    const guard = createRecipientGuard({
      nodeEnv: "production",
      limit: 1,
      accountLimit: 1,
      globalLimit: 1,
    });
    expect(guard.admit("an@b.vn", { accountId: 1, quota: "customer" as const })).toEqual({
      ok: true,
    });
    expect(guard.admit("an@b.vn", { accountId: 1, quota: "customer" as const }).ok).toBe(false);
    for (let i = 0; i < 3; i++) expect(guard.admit("an@b.vn", admin)).toEqual({ ok: true });
    expect(guard.admit("x@demo.local", admin)).toEqual({ ok: false, reason: "demo_domain" });
    expect(guard.admit("a b@b.vn", admin)).toEqual({ ok: false, reason: "invalid_recipient" });
  });

  it("thư Quản lý không tiêu hạn mức của khách", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", limit: 1, globalLimit: 1 });
    for (let i = 0; i < 5; i++) expect(guard.admit("an@b.vn", admin)).toEqual({ ok: true });
    expect(guard.admit("an@b.vn", { accountId: 1, quota: "customer" as const })).toEqual({
      ok: true,
    });
  });
});
