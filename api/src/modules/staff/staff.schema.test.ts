import { describe, expect, it } from "vitest";
import { slugParamSchema } from "../browse/browse.schema";
import { checkInParamSchema, staffScheduleParamSchema } from "./staff.schema";

// staff-schedule TC-073 (design 2.1): dùng lại schema có sẵn, cùng kết quả với TC-014, TC-036.

describe("staff-schedule TC-073: staffScheduleParamSchema", () => {
  it("chính là slugParamSchema", () => {
    expect(staffScheduleParamSchema).toBe(slugParamSchema);
  });
  it.each(["ab", "UPPER-CASE", "a_b", "-abc", "a".repeat(101), " abc"])("từ chối %j", (slug) => {
    expect(staffScheduleParamSchema.safeParse({ slug }).success).toBe(false);
  });
  it("nhận slug hợp lệ", () => {
    expect(staffScheduleParamSchema.parse({ slug: "clb-pickleball-sao-mai" })).toEqual({
      slug: "clb-pickleball-sao-mai",
    });
  });
});

describe("staff-schedule TC-073: checkInParamSchema", () => {
  it.each(["abc", "0", "-1", "1.5", "1e3", "2147483648", " 1", ""])("từ chối %j", (id) => {
    const r = checkInParamSchema.safeParse({ id });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("Mã không hợp lệ");
  });
  it("nhận chuỗi chữ số, bỏ trường lạ", () => {
    expect(checkInParamSchema.parse({ id: "2147483647", extra: "x" })).toEqual({
      id: 2147483647,
    });
  });
});
