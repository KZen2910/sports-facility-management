import { describe, expect, it } from "vitest";
import { SPORT_MESSAGES as M, sportSchema } from "./sport.schema";

// TC-132 (Q-QA-01): một câu cho cả biên dưới và biên trên.

const messageOf = (name: unknown) => {
  const result = sportSchema.safeParse({ name });
  return result.success ? undefined : result.error.issues[0]?.message;
};

describe("sportSchema", () => {
  it.each(["", "   ", undefined])("trống (%s) → Vui lòng nhập tên môn", (name) => {
    expect(messageOf(name)).toBe(M.nameRequired);
  });

  it("1 và 51 ký tự → Tên môn cần từ 2 đến 50 ký tự", () => {
    expect(messageOf("A")).toBe(M.nameLength);
    expect(messageOf("a".repeat(51))).toBe(M.nameLength);
  });

  it("2 và 50 hợp lệ; trim; bỏ trường lạ", () => {
    expect(messageOf("AB")).toBeUndefined();
    expect(messageOf("a".repeat(50))).toBeUndefined();
    expect(sportSchema.parse({ name: " Pickleball ", isActive: false, id: 999 })).toEqual({
      name: "Pickleball",
    });
  });
});
