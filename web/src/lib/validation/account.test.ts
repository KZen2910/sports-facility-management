import { describe, expect, it } from "vitest";
import { addDays, vnToday } from "@/features/browse/dates";
import { ACCOUNT_MESSAGES, ageOn, profileFormSchema } from "./account";

const base = { name: "Nguyễn Văn Bình", phone: "0912345678" };
const parse = (extra: Record<string, unknown>) =>
  profileFormSchema.safeParse({ ...base, ...extra });

describe("profileFormSchema: ô ngày sinh dd/MM/yyyy của form (account-tabs FE-1)", () => {
  it("dd/MM/yyyy → YYYY-MM-DD gửi API", () => {
    const result = parse({ birthDate: "15/03/2000" });
    expect(result.success && result.data.birthDate).toBe("2000-03-15");
  });

  it("ô trống → null (xoá); thiếu → không gửi (giữ nguyên)", () => {
    const empty = parse({ birthDate: "", gender: "" });
    expect(empty.success && empty.data.birthDate).toBeNull();
    expect(empty.success && empty.data.gender).toBeNull();
    const missing = parse({});
    expect(missing.success && "birthDate" in missing.data && missing.data.birthDate).toBeFalsy();
  });

  it.each(["31/02/2000", "1/1/2000", "abc", "15-03-2000"])(
    "%s → Ngày sinh không hợp lệ",
    (value) => {
      const result = parse({ birthDate: value });
      expect(result.success).toBe(false);
      expect(!result.success && result.error.issues[0]?.message).toBe(
        ACCOUNT_MESSAGES.birthDateInvalid,
      );
    },
  );

  it("tương lai → Ngày sinh không hợp lệ; dưới 10 tuổi / trên 100 → Tuổi phải từ 10 đến 100", () => {
    const tomorrow = addDays(vnToday(new Date()), 1).split("-").reverse().join("/");
    expect(!parse({ birthDate: tomorrow }).success).toBe(true);
    const young = parse({ birthDate: "01/01/" + (Number(vnToday(new Date()).slice(0, 4)) - 5) });
    expect(!young.success && young.error.issues[0]?.message).toBe(ACCOUNT_MESSAGES.ageRange);
    const old = parse({ birthDate: "01/01/1900" });
    expect(!old.success && old.error.issues[0]?.message).toBe(ACCOUNT_MESSAGES.ageRange);
  });

  it("giới tính ngoài enum → Dữ liệu không hợp lệ", () => {
    const result = parse({ gender: "ROBOT" });
    expect(!result.success && result.error.issues[0]?.message).toBe(ACCOUNT_MESSAGES.genderInvalid);
  });
});

describe("ageOn", () => {
  it("tuổi tròn năm, sinh 29/02 tính 28/02 năm không nhuận", () => {
    expect(ageOn("2000-02-29", "2026-02-27")).toBe(25);
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(26);
    expect(ageOn("2000-02-29", "2028-02-28")).toBe(27);
    expect(ageOn("2000-02-29", "2028-02-29")).toBe(28);
  });
});
