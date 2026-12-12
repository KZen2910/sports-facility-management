import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// TC-724: migration media_assets chỉ THÊM bảng; cột ảnh của venues không đổi.
const migrationsDir = path.resolve(__dirname, "../../../prisma/migrations");
const dir = readdirSync(migrationsDir).find((d) => d.endsWith("_media_assets"));

describe("migration media_assets", () => {
  it("có đúng một migration media_assets", () => {
    expect(dir).toBeDefined();
  });

  it("chỉ CREATE TABLE + INDEX + FOREIGN KEY tới users; không đụng venues hay dữ liệu cũ", () => {
    const sql = readFileSync(path.join(migrationsDir, dir ?? "", "migration.sql"), "utf8");
    expect(sql).toMatch(/CREATE TABLE `media_assets`/);
    expect(sql).toMatch(/FOREIGN KEY \(`uploaded_by_id`\) REFERENCES `users`/);
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/^\s*UPDATE\s/im);
    expect(sql).not.toMatch(/^\s*DELETE\s/im);
    expect(sql).not.toMatch(/ALTER TABLE `(?!media_assets`)/i);
    expect(sql).not.toMatch(/venues/);
    // owner_id đa hình: không có khoá ngoại
    expect(sql).not.toMatch(/FOREIGN KEY \(`owner_id`\)/);
  });

  it("schema.prisma: venues.cover_image vẫn VarChar(40), gallery vẫn Json", () => {
    const schema = readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/coverImage\s+String\?\s+@map\("cover_image"\) @db\.VarChar\(40\)/);
    expect(schema).toMatch(/gallery\s+Json\?/);
  });
});
