import { describe, expect, it } from "vitest";
import { createMcpTokenSchema } from "./mcpTokens.schema";

// TC-005: schema tạo token (strict, không ép kiểu, tên cắt khoảng trắng).
const parse = (body: unknown) => createMcpTokenSchema.safeParse(body);
const messages = (body: unknown): string[] => {
  const r = parse(body);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("TC-005 createMcpTokenSchema", () => {
  it.each(["", "   ", "a".repeat(51)])("tên %j sai → 'Tên token từ 1 đến 50 ký tự'", (name) => {
    expect(messages({ name })).toContain("Tên token từ 1 đến 50 ký tự");
  });

  it("tên 1 và 50 ký tự hợp lệ; '  Laptop  ' → 'Laptop'", () => {
    expect(parse({ name: "a" }).success).toBe(true);
    expect(parse({ name: "a".repeat(50) }).success).toBe(true);
    const r = parse({ name: "  Laptop  " });
    expect(r.success && r.data.name).toBe("Laptop");
  });

  it("thiếu / sai kiểu tên → câu theo trường", () => {
    expect(messages({})).toContain("Tên token từ 1 đến 50 ký tự");
    expect(messages({ name: 5 })).toContain("Tên token từ 1 đến 50 ký tự");
  });

  it("mặc định scope READ và 30 ngày", () => {
    const r = parse({ name: "x" });
    expect(r.success && r.data).toEqual({ name: "x", scope: "READ", expiresInDays: 30 });
  });

  it.each(["ADMIN", "read", "", null, 1])("scope %j → 'Loại token không hợp lệ'", (scope) => {
    expect(messages({ name: "x", scope })).toContain("Loại token không hợp lệ");
  });

  it.each([0, 7, 29, 31, 60, 89, 91, 365, "30", null, -30, 30.5, true])(
    "expiresInDays %j → 'Hạn chỉ chọn 30 hoặc 90 ngày'",
    (expiresInDays) => {
      expect(messages({ name: "x", expiresInDays })).toContain("Hạn chỉ chọn 30 hoặc 90 ngày");
    },
  );

  it("30 và 90 hợp lệ", () => {
    for (const expiresInDays of [30, 90]) {
      const r = parse({ name: "x", scope: "READ_WRITE", expiresInDays });
      expect(r.success && r.data.expiresInDays).toBe(expiresInDays);
    }
  });

  it.each(["userId", "tokenHash", "expiresAt", "revokedAt", "tokenPrefix"])(
    "trường lạ %s → lỗi (strict), không bao giờ đi vào Prisma",
    (key) => {
      const r = parse({ name: "x", [key]: 1 });
      expect(r.success).toBe(false);
      expect(messages({ name: "x", [key]: 1 })).toContain("Dữ liệu có trường không được phép");
    },
  );

  it("body không phải object → lỗi", () => {
    expect(parse(null).success).toBe(false);
    expect(parse("x").success).toBe(false);
    expect(parse([]).success).toBe(false);
  });
});
