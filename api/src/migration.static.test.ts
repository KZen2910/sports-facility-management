import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// account-tabs (TC-900, TC-932, TC-973): các migration chỉ THÊM cột / bảng / index / khoá ngoại, không
// đụng dữ liệu cũ, không bỏ khoá ngoại nào.
const migrationsDir = path.resolve(__dirname, "../prisma/migrations");

const sqlOf = (suffix: string): string => {
  const matches = readdirSync(migrationsDir).filter((d) => d.endsWith(`_${suffix}`));
  expect(matches, `đúng một migration ${suffix}`).toHaveLength(1);
  return readFileSync(path.join(migrationsDir, matches[0] ?? "", "migration.sql"), "utf8");
};

const expectAdditiveOnly = (sql: string) => {
  expect(sql).not.toMatch(/\bDROP\b/i);
  expect(sql).not.toMatch(/^\s*UPDATE\s/im);
  expect(sql).not.toMatch(/^\s*DELETE\s/im);
  expect(sql).not.toMatch(/\bMODIFY\b|\bRENAME\b/i);
};

describe("migration account_profile_fields (TC-900)", () => {
  const sql = sqlOf("account_profile_fields");

  it("chỉ ADD COLUMN / UNIQUE INDEX / FOREIGN KEY SET NULL trên users", () => {
    expectAdditiveOnly(sql);
    for (const col of ["avatar_media_id", "birth_date", "cover_media_id", "gender"]) {
      expect(sql).toMatch(new RegExp(`ADD COLUMN \`${col}\``));
    }
    expect(sql).toMatch(/CREATE UNIQUE INDEX `users_avatar_media_id_key`/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX `users_cover_media_id_key`/);
    expect(sql).toMatch(
      /FOREIGN KEY \(`avatar_media_id`\) REFERENCES `media_assets`\(`id`\) ON DELETE SET NULL/,
    );
    expect(sql).toMatch(
      /FOREIGN KEY \(`cover_media_id`\) REFERENCES `media_assets`\(`id`\) ON DELETE SET NULL/,
    );
  });

  it("không bỏ khoá ngoại uploaded_by_id (chỉ đổi tên quan hệ trong schema)", () => {
    expect(sql).not.toMatch(/DROP FOREIGN KEY/i);
    expect(sql).not.toMatch(/uploaded_by_id/);
    expect(sql).not.toMatch(/ALTER TABLE `(?!users`)/i);
  });
});

describe("migration user_email_preferences (TC-932)", () => {
  const sql = sqlOf("user_email_preferences");

  it("hai cột BOOLEAN NOT NULL DEFAULT true, không đụng dữ liệu cũ", () => {
    expectAdditiveOnly(sql);
    expect(sql).toMatch(/ADD COLUMN `notify_booking_confirmed` BOOLEAN NOT NULL DEFAULT true/);
    expect(sql).toMatch(/ADD COLUMN `notify_self_cancelled` BOOLEAN NOT NULL DEFAULT true/);
    expect(sql).not.toMatch(/ALTER TABLE `(?!users`)/i);
  });
});

describe("migration user_sessions (TC-973)", () => {
  const sql = sqlOf("user_sessions");

  it("tạo bảng sessions mới: public_id UNIQUE, 3 index, khoá ngoại CASCADE, không đụng bảng cũ", () => {
    expectAdditiveOnly(sql);
    expect(sql).toMatch(/CREATE TABLE `sessions`/);
    expect(sql).toMatch(/UNIQUE INDEX `sessions_public_id_key`\(`public_id`\)/);
    expect(sql.match(/^\s+INDEX `sessions_/gm)).toHaveLength(3);
    expect(sql).toMatch(/FOREIGN KEY \(`user_id`\) REFERENCES `users`\(`id`\) ON DELETE CASCADE/);
    expect(sql).not.toMatch(/ALTER TABLE `(?!sessions`)/i);
  });
});
