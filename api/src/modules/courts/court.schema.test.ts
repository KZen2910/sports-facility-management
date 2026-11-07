import { describe, expect, it } from "vitest";
import { COURT_MESSAGES as M, courtSchema } from "./court.schema";

// TC-101, TC-102: schema sân con.

const errorsOf = (input: Record<string, unknown>) => {
  const result = courtSchema.safeParse({ name: "Sân 1", sportId: 1, ...input });
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
};

describe("courtSchema", () => {
  it.each(["", "   ", undefined])("name trống (%s) → câu bắt buộc", (name) => {
    expect(errorsOf({ name })).toEqual({ name: M.nameRequired });
  });

  it("1 và 50 ký tự hợp lệ, 51 lỗi", () => {
    expect(errorsOf({ name: "1" })).toEqual({});
    expect(errorsOf({ name: "a".repeat(50) })).toEqual({});
    expect(errorsOf({ name: "a".repeat(51) })).toEqual({ name: M.nameLength });
  });

  it("thiếu / null sportId → Vui lòng chọn môn", () => {
    expect(errorsOf({ sportId: undefined })).toEqual({ sportId: M.sportRequired });
    expect(errorsOf({ sportId: null })).toEqual({ sportId: M.sportRequired });
  });

  it.each([0, -1, 1.5, "2"])("sportId %s → lỗi", (sportId) => {
    expect(errorsOf({ sportId })).toEqual({ sportId: M.sportInvalid });
  });

  it("bỏ venueId, isActive; trim tên", () => {
    expect(
      courtSchema.parse({ name: "  Sân 1 ", sportId: 2, venueId: 9, isActive: false }),
    ).toEqual({
      name: "Sân 1",
      sportId: 2,
    });
  });
});
