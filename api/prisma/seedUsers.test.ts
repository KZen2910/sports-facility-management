import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { Role } from "../src/generated/prisma/enums";
import { SEED_ACCOUNT_EMAILS } from "../src/lib/seedAccounts";
import { DEMO_PASSWORD, SEED_USERS, seedPasswordOf, unlistedSeedEmails } from "./seedUsers";

// people H-1 (review bảo mật 2026-11-24): khi bật chế độ demo, tài khoản seed STAFF / ADMIN tự được
// coi là demo NHỜ có trong SEED_ACCOUNT_EMAILS. Seed tạo STAFF / ADMIN ngoài danh sách = lỗ hổng
// (mật khẩu công khai, thấy liên hệ khách thật, đổi được mật khẩu tài khoản dùng chung).
describe("tài khoản seed (people H-1)", () => {
  it("không có tài khoản STAFF / ADMIN nào ngoài SEED_ACCOUNT_EMAILS", () => {
    const privileged = SEED_USERS.filter((u) => u.role === Role.STAFF || u.role === Role.ADMIN);
    expect(privileged.length).toBeGreaterThan(0);
    expect(unlistedSeedEmails(privileged, SEED_ACCOUNT_EMAILS)).toEqual([]);
  });

  it("mọi tài khoản seed có trong danh sách và ngược lại (danh sách không có email thừa)", () => {
    expect(unlistedSeedEmails(SEED_USERS, SEED_ACCOUNT_EMAILS)).toEqual([]);
    expect(
      unlistedSeedEmails(
        SEED_ACCOUNT_EMAILS.map((email) => ({ email })),
        SEED_USERS.map((u) => u.email),
      ),
    ).toEqual([]);
  });

  it("staff2@demo.local là STAFF seed (bị coi là demo khi bật chế độ demo)", () => {
    expect(SEED_USERS.find((u) => u.email === "staff2@demo.local")?.role).toBe(Role.STAFF);
  });

  it("seed.ts chỉ ghi bảng users ở MỘT chỗ: upsert duyệt SEED_USERS", () => {
    const src = readFileSync(join(__dirname, "seed.ts"), "utf8");
    const writes = src.match(/\.user\.(create|createMany|upsert|update|updateMany)\(/g) ?? [];
    expect(writes).toEqual([".user.upsert("]);
    expect(src).toMatch(/for \(const u of SEED_USERS\)/);
  });

  it("unlistedSeedEmails so chữ thường", () => {
    expect(unlistedSeedEmails([{ email: "A@x.y" }, { email: "b@x.y" }], ["a@X.y"])).toEqual([
      "b@x.y",
    ]);
  });
});

// admin-dashboard review M-1 (2026-11-26): khach3–5 là chủ đơn mẫu, không phải tài khoản thử – mật khẩu
// ngẫu nhiên mỗi lần seed, không ai đăng nhập được bằng mật khẩu demo công khai.
describe("mật khẩu tài khoản seed (admin-dashboard M-1)", () => {
  const NO_LOGIN = ["khach3@demo.local", "khach4@demo.local", "khach5@demo.local"];
  const byEmail = (email: string) => {
    const u = SEED_USERS.find((x) => x.email === email);
    if (!u) throw new Error(`thiếu ${email}`);
    return u;
  };

  it("đúng khach3–5 là demoLogin: false; mọi tài khoản khác dùng mật khẩu demo", () => {
    expect(SEED_USERS.filter((u) => !u.demoLogin).map((u) => u.email)).toEqual(NO_LOGIN);
    for (const u of SEED_USERS.filter((x) => x.demoLogin)) {
      expect(seedPasswordOf(u)).toBe(DEMO_PASSWORD);
    }
  });

  it("khach3–5 KHÔNG đăng nhập được bằng Demo@12345 (so bcrypt như auth.service)", async () => {
    for (const email of NO_LOGIN) {
      const hash = await bcrypt.hash(seedPasswordOf(byEmail(email)), 4);
      expect(await bcrypt.compare("Demo@12345", hash)).toBe(false);
      expect(await bcrypt.compare(DEMO_PASSWORD, hash)).toBe(false);
    }
    // đối chứng: tài khoản thử vẫn đăng nhập được
    const demoHash = await bcrypt.hash(seedPasswordOf(byEmail("customer@demo.local")), 4);
    expect(await bcrypt.compare("Demo@12345", demoHash)).toBe(true);
  });

  it("mật khẩu ngẫu nhiên: 32 byte base64url (43 ký tự), mỗi lần gọi một giá trị khác", () => {
    const u = byEmail("khach3@demo.local");
    const values = new Set(Array.from({ length: 20 }, () => seedPasswordOf(u)));
    expect(values.size).toBe(20);
    for (const v of values) expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // nguồn ngẫu nhiên tiêm được (test cố định giá trị)
    expect(seedPasswordOf(u, () => "x")).toBe("x");
  });

  it("seed.ts hash theo seedPasswordOf, không in mật khẩu ngẫu nhiên, vẫn tăng token_version", () => {
    const src = readFileSync(join(__dirname, "seed.ts"), "utf8");
    expect(src).toMatch(/bcrypt\.hash\(seedPasswordOf\(u\), 10\)/);
    expect(src).toMatch(/u\.demoLogin\s*\?\s*demoPasswordHash/);
    expect(src).toMatch(/tokenVersion: \{ increment: 1 \}/);
    // không log giá trị seedPasswordOf
    expect(src).not.toMatch(/console\.\w+\([^)]*seedPasswordOf/);
    // mật khẩu demo chỉ có một nguồn (seedUsers.ts)
    expect(src).not.toMatch(/"Demo@12345"/);
  });
});
