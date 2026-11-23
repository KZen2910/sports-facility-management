import { describe, expect, it } from "vitest";
import { LIST_MESSAGES, pageSchema, searchSchema } from "./commonSchemas";

// pageSchema / searchSchema chuyển từ admin-bookings sang lib (people BE-4, TC-128): giữ quy tắc và câu.
const messageOf = (r: { success: boolean; error?: { issues: Array<{ message: string }> } }) =>
  r.error?.issues[0]?.message;

describe("pageSchema", () => {
  it("thiếu → 1; '1'..'1000' nhận", () => {
    expect(pageSchema.parse(undefined)).toBe(1);
    expect(pageSchema.parse("1")).toBe(1);
    expect(pageSchema.parse("1000")).toBe(1000);
  });
  it.each(["0", "-1", "1.5", "abc", "1001", "1e1", " 1", ""])("'%s' → Trang không hợp lệ", (v) => {
    expect(messageOf(pageSchema.safeParse(v))).toBe(LIST_MESSAGES.pageInvalid);
  });
  it("mảng (tham số lặp) → Trang không hợp lệ", () => {
    expect(messageOf(pageSchema.safeParse(["1", "2"]))).toBe(LIST_MESSAGES.pageInvalid);
  });
});

describe("searchSchema", () => {
  it("chuẩn hoá NFC, trim, gộp khoảng trắng", () => {
    expect(searchSchema.parse("  Trần   Bình ")).toBe("Trần Bình");
  });
  it.each([
    ["a", LIST_MESSAGES.searchTooShort],
    [" a ", LIST_MESSAGES.searchTooShort],
    ["  ", LIST_MESSAGES.searchTooShort],
    ["x".repeat(101), LIST_MESSAGES.searchTooLong],
  ])("'%s' → lỗi", (v, msg) => {
    expect(messageOf(searchSchema.safeParse(v))).toBe(msg);
  });
  it("mảng → Từ khoá tìm kiếm không hợp lệ", () => {
    expect(messageOf(searchSchema.safeParse(["ab", "cd"]))).toBe(LIST_MESSAGES.searchInvalid);
  });
});
