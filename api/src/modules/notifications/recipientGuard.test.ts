import { describe, expect, it } from "vitest";
import {
  GLOBAL_DAILY_LIMIT,
  RECIPIENT_LIMIT,
  RECIPIENT_WINDOW_MS,
  createRecipientGuard,
  isValidRecipient,
  recipientKey,
} from "./recipientGuard";

// email TC-075, TC-077, TC-078, TC-044 (unit): demo.local khi production [Q-QA-09], hạn mức 20 / 24
// giờ cửa sổ trượt [Q-QA-10], kiểm định dạng địa chỉ.

describe("email TC-075 – demo.local khi production [Q-QA-09]", () => {
  const blocked = ["customer@demo.local", "KHACH2@DEMO.LOCAL", "a@sub.demo.local"];
  const allowed = ["demo.local@gmail.com", "a@demo.local.evil.com"];

  it.each(blocked)("production: %s → skipped demo_domain", (email) => {
    const guard = createRecipientGuard({ nodeEnv: "production" });
    expect(guard.admit(email)).toEqual({ ok: false, reason: "demo_domain" });
  });

  it.each(allowed)("production: %s vẫn gửi", (email) => {
    const guard = createRecipientGuard({ nodeEnv: "production" });
    expect(guard.admit(email)).toEqual({ ok: true });
  });

  it.each(["development", "test"])("%s: không bỏ qua @demo.local", (nodeEnv) => {
    const guard = createRecipientGuard({ nodeEnv });
    for (const email of [...blocked, ...allowed]) expect(guard.admit(email)).toEqual({ ok: true });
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
      expect(guard.admit(i % 2 === 0 ? "ka@test.local" : "KA@TEST.LOCAL")).toEqual({ ok: true });
      now += 60_000;
    }
    expect(guard.admit("Ka@Test.Local")).toEqual({ ok: false, reason: "recipient_limit" });
    expect(guard.admit("kb@test.local")).toEqual({ ok: true });

    now = first + RECIPIENT_WINDOW_MS - 1;
    expect(guard.admit("ka@test.local")).toEqual({ ok: false, reason: "recipient_limit" });
    now = first + RECIPIENT_WINDOW_MS + 1;
    expect(guard.admit("ka@test.local")).toEqual({ ok: true });
    // chỉ thư đầu rời cửa sổ: lần kế tiếp lại đầy
    expect(guard.admit("ka@test.local")).toEqual({ ok: false, reason: "recipient_limit" });
  });

  it("reset xoá bộ đếm", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", limit: 1 });
    guard.admit("a@b.vn");
    expect(guard.admit("a@b.vn")).toEqual({ ok: false, reason: "recipient_limit" });
    guard.reset();
    expect(guard.admit("a@b.vn")).toEqual({ ok: true });
  });
});

describe("email TC-078 – việc bị skipped không tính vào hạn mức", () => {
  it("demo / invalid không tính; mỗi lần admit thành công tính đúng 1", () => {
    const guard = createRecipientGuard({ nodeEnv: "production", limit: 2 });
    // bị chặn → không tính
    expect(guard.admit("x@demo.local").ok).toBe(false);
    expect(guard.admit("bad email@x.vn").ok).toBe(false);
    expect(guard.admit("a@b.vn")).toEqual({ ok: true });
    expect(guard.admit("a@b.vn")).toEqual({ ok: true });
    expect(guard.admit("a@b.vn")).toEqual({ ok: false, reason: "recipient_limit" });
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
    expect(guard.admit(email)).toEqual({ ok: false, reason: "invalid_recipient" });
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
      expect(guard.admit(variants[i % variants.length] ?? "")).toEqual({ ok: true });
    }
    expect(guard.admit("an.nguyen+new@googlemail.com")).toEqual({
      ok: false,
      reason: "recipient_limit",
    });
    // nhà cung cấp khác: dấu chấm là địa chỉ khác, chỉ bỏ +tag
    expect(guard.admit("an.nguyen@outlook.com")).toEqual({ ok: true });
  });

  it("nhà cung cấp khác: +tag chung hạn mức với địa chỉ gốc", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", limit: 2 });
    expect(guard.admit("an@example.vn")).toEqual({ ok: true });
    expect(guard.admit("an+1@example.vn")).toEqual({ ok: true });
    expect(guard.admit("an+2@example.vn")).toEqual({ ok: false, reason: "recipient_limit" });
    expect(guard.admit("a.n@example.vn")).toEqual({ ok: true });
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
      expect(guard.admit(`k${i}@test.local`)).toEqual({ ok: true });
      now += 1_000;
    }
    expect(guard.admit("new@test.local")).toEqual({ ok: false, reason: "global_limit" });
    now = first + RECIPIENT_WINDOW_MS - 1;
    expect(guard.admit("new@test.local")).toEqual({ ok: false, reason: "global_limit" });
    now = first + RECIPIENT_WINDOW_MS + 1;
    expect(guard.admit("new@test.local")).toEqual({ ok: true });
    expect(guard.admit("new2@test.local")).toEqual({ ok: false, reason: "global_limit" });
  });

  it("việc bị skipped (demo, invalid, recipient_limit, global_limit) không tính vào tổng", () => {
    const guard = createRecipientGuard({ nodeEnv: "production", limit: 1, globalLimit: 2 });
    expect(guard.admit("a@b.vn")).toEqual({ ok: true });
    expect(guard.admit("a@b.vn")).toEqual({ ok: false, reason: "recipient_limit" });
    expect(guard.admit("x@demo.local").ok).toBe(false);
    expect(guard.admit("bad email@x.vn").ok).toBe(false);
    expect(guard.admit("c@b.vn")).toEqual({ ok: true });
    expect(guard.admit("d@b.vn")).toEqual({ ok: false, reason: "global_limit" });
  });

  it("reset xoá cả bộ đếm tổng", () => {
    const guard = createRecipientGuard({ nodeEnv: "development", globalLimit: 1 });
    expect(guard.admit("a@b.vn")).toEqual({ ok: true });
    expect(guard.admit("b@b.vn")).toEqual({ ok: false, reason: "global_limit" });
    guard.reset();
    expect(guard.admit("b@b.vn")).toEqual({ ok: true });
  });
});
