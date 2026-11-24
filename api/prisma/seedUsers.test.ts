import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Role } from "../src/generated/prisma/enums";
import { SEED_ACCOUNT_EMAILS } from "../src/lib/seedAccounts";
import { SEED_USERS, unlistedSeedEmails } from "./seedUsers";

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
