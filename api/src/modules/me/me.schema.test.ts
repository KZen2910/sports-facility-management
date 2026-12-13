import { describe, expect, it } from "vitest";
import { COMMON_MESSAGES } from "../../lib/commonSchemas";
import { AUTH_MESSAGES as A } from "../auth/auth.schema";
import { MY_BOOKINGS_PAGE_SIZE } from "../bookings/booking.mine.rules";
import {
  MAX_PAGE,
  ME_MESSAGES as M,
  bookingIdParamSchema,
  changePasswordSchema,
  myBookingsQuerySchema,
  sessionIdParamSchema,
  updateProfileSchema,
} from "./me.schema";

// Unit test schema của module me (my-account TC-003, TC-022, TC-042..TC-045, TC-054, TC-055, TC-092).

type Schema = { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
const errorsOf = (schema: Schema, input: unknown): (readonly [string, string])[] => {
  const r = (schema as typeof updateProfileSchema).safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => [i.path.join("."), i.message] as const);
};

describe("myBookingsQuerySchema (my-account TC-003, TC-092)", () => {
  it("hằng số", () => {
    expect(MY_BOOKINGS_PAGE_SIZE).toBe(10);
    expect(MAX_PAGE).toBe(1000);
  });

  it("không tham số → tab upcoming, page 1", () => {
    expect(myBookingsQuerySchema.parse({})).toEqual({ tab: "upcoming", page: 1 });
  });

  it.each(["upcoming", "past", "cancelled"])("tab %s hợp lệ", (tab) => {
    expect(myBookingsQuerySchema.parse({ tab }).tab).toBe(tab);
  });

  it("page 01 → 1, page 1000 → 1000", () => {
    expect(myBookingsQuerySchema.parse({ page: "01" }).page).toBe(1);
    expect(myBookingsQuerySchema.parse({ page: "1000" }).page).toBe(1000);
  });

  it.each([["abc"], ["UPCOMING"], [""], [["upcoming", "past"]]])("tab %j → lỗi tab", (tab) => {
    expect(errorsOf(myBookingsQuerySchema, { tab })).toEqual([["tab", M.tabInvalid]]);
  });

  it.each([
    ["0"],
    ["-1"],
    ["1.5"],
    ["abc"],
    ["1e1"],
    [" 1"],
    [""],
    ["1001"],
    [["1", "2"]],
    ["0x10"],
  ])("page %j → lỗi page", (page) => {
    expect(errorsOf(myBookingsQuerySchema, { page })).toEqual([["page", M.pageInvalid]]);
  });

  it("tham số lạ (userId, status) bị bỏ", () => {
    expect(myBookingsQuerySchema.parse({ userId: "5", status: "CANCELLED" })).toEqual({
      tab: "upcoming",
      page: 1,
    });
  });
});

describe("bookingIdParamSchema (my-account TC-022)", () => {
  it("số nguyên dương dạng chuỗi", () => {
    expect(bookingIdParamSchema.parse({ id: "123" })).toEqual({ id: 123 });
    expect(bookingIdParamSchema.parse({ id: "2147483647" })).toEqual({ id: 2147483647 });
  });

  it.each(["abc", "0", "-1", "1.5", "1e1", "0x10", "2147483648", " ", "%20"])(
    "id %j → Mã không hợp lệ",
    (id) => {
      const errors = errorsOf(bookingIdParamSchema, { id });
      expect(errors.length).toBeGreaterThan(0);
      for (const [field, message] of errors) {
        expect(field).toBe("id");
        expect(message).toBe(COMMON_MESSAGES.idInvalid);
      }
    },
  );
});

describe("updateProfileSchema (my-account TC-042..TC-046)", () => {
  it("review L3: họ tên chứa ký tự điều khiển / định dạng → câu riêng", () => {
    // Viết bằng mã thoát để file test không chứa ký tự vô hình
    for (const name of ["Bình\u202Enib", "An\u0000h", "Bì\u200Bnh", "Bình\nAn"]) {
      const r = updateProfileSchema.safeParse({ name: `Nguyễn ${name} X` });
      expect(r.success, JSON.stringify(name)).toBe(false);
      expect(r.error?.issues.map((i) => [i.path.join("."), i.message])).toEqual([
        ["name", "Họ tên chứa ký tự không hợp lệ"],
      ]);
    }
  });

  it("TC-040: chuẩn hoá số +84, trim họ tên", () => {
    expect(
      updateProfileSchema.parse({ name: "  Nguyễn Văn Bình ", phone: "+84 912 345 678" }),
    ).toEqual({ name: "Nguyễn Văn Bình", phone: "0912345678" });
  });

  it.each([[""], [null], [undefined]])("TC-042: phone %j → undefined (xoá số)", (phone) => {
    expect(updateProfileSchema.parse({ name: "An", phone }).phone).toBeUndefined();
  });

  it("TC-043: tên NFD lưu NFC; 100 chữ tính sau NFC", () => {
    const nfd = "Nguyễn Văn Bình".normalize("NFD");
    expect(updateProfileSchema.parse({ name: nfd }).name).toBe("Nguyễn Văn Bình".normalize("NFC"));
    expect(errorsOf(updateProfileSchema, { name: "ệ".repeat(100).normalize("NFD") })).toEqual([]);
  });

  it("TC-044: họ tên sai", () => {
    expect(errorsOf(updateProfileSchema, {})).toEqual([["name", A.nameRequired]]);
    expect(errorsOf(updateProfileSchema, { name: "" })).toEqual([["name", A.nameRequired]]);
    expect(errorsOf(updateProfileSchema, { name: "   " })).toEqual([["name", A.nameRequired]]);
    expect(errorsOf(updateProfileSchema, { name: "A" })).toEqual([["name", A.nameLength]]);
    expect(errorsOf(updateProfileSchema, { name: "a".repeat(101) })).toEqual([
      ["name", A.nameLength],
    ]);
    expect(errorsOf(updateProfileSchema, { name: 123 })).toEqual([["name", A.nameLength]]);
  });

  it.each([["091234567"], ["09123456789"], ["abc"], ["+84 91234"], ["1912345678"], [123]])(
    "TC-044: phone %j → lỗi SĐT",
    (phone) => {
      expect(errorsOf(updateProfileSchema, { name: "An", phone })).toEqual([
        ["phone", A.phoneInvalid],
      ]);
    },
  );

  it("TC-044: body không phải object", () => {
    for (const body of [[], "text", null]) {
      expect(errorsOf(updateProfileSchema, body)).toEqual([["", A.bodyInvalid]]);
    }
  });

  it("TC-045: trường lạ bị bỏ", () => {
    const parsed = updateProfileSchema.parse({
      name: "An",
      email: "x@evil.local",
      role: "ADMIN",
      passwordHash: "x",
      id: 99,
      tokenVersion: 99,
    });
    expect(parsed).toEqual({ name: "An" });
  });
});

describe("changePasswordSchema (my-account TC-054, TC-055)", () => {
  const ok = {
    currentPassword: "Matkhau2025",
    newPassword: "Matkhau2026",
    confirmPassword: "Matkhau2026",
  };

  it("hợp lệ; trường lạ bị bỏ", () => {
    expect(changePasswordSchema.parse({ ...ok, userId: 5 })).toEqual(ok);
  });

  it("thiếu / rỗng từng ô", () => {
    expect(errorsOf(changePasswordSchema, {})).toEqual([
      ["currentPassword", A.passwordRequired],
      ["newPassword", A.passwordRequired],
      ["confirmPassword", A.confirmRequired],
    ]);
    expect(errorsOf(changePasswordSchema, { ...ok, currentPassword: "" })).toEqual([
      ["currentPassword", A.passwordRequired],
    ]);
    // Cùng hành vi với đăng ký: ô rỗng báo "Vui lòng nhập lại", kèm câu không khớp của refine
    expect(errorsOf(changePasswordSchema, { ...ok, confirmPassword: "" })).toEqual([
      ["confirmPassword", A.confirmRequired],
      ["confirmPassword", A.confirmMismatch],
    ]);
  });

  it.each([["abcdefgh"], ["12345678"], ["abc1234"]])(
    "mật khẩu mới %s sai quy tắc → lỗi ở newPassword",
    (newPassword) => {
      expect(
        errorsOf(changePasswordSchema, { ...ok, newPassword, confirmPassword: newPassword }),
      ).toEqual([["newPassword", A.passwordPolicy]]);
    },
  );

  it("mật khẩu mới 65 ký tự → tối đa 64", () => {
    const p = `${"a".repeat(64)}1`;
    expect(errorsOf(changePasswordSchema, { ...ok, newPassword: p, confirmPassword: p })).toEqual([
      ["newPassword", A.passwordMax],
    ]);
  });

  it("mật khẩu hiện tại 65 ký tự → tối đa 64", () => {
    expect(errorsOf(changePasswordSchema, { ...ok, currentPassword: "a".repeat(65) })).toEqual([
      ["currentPassword", A.passwordMax],
    ]);
  });

  it("nhập lại lệch → confirmPassword", () => {
    expect(errorsOf(changePasswordSchema, { ...ok, confirmPassword: "Matkhau2027" })).toEqual([
      ["confirmPassword", A.confirmMismatch],
    ]);
  });

  it("[Q11] mật khẩu mới trùng hiện tại → newPassword", () => {
    expect(
      errorsOf(changePasswordSchema, {
        currentPassword: ok.currentPassword,
        newPassword: ok.currentPassword,
        confirmPassword: ok.currentPassword,
      }),
    ).toEqual([["newPassword", M.sameAsCurrent]]);
  });

  it("TC-055: 8 ký tự, 64 ký tự, chỉ khác hoa thường → hợp lệ", () => {
    const p64 = `${"a".repeat(63)}1`;
    for (const newPassword of ["abcdefg1", p64, "MATKHAU2025"]) {
      expect(
        errorsOf(changePasswordSchema, { ...ok, newPassword, confirmPassword: newPassword }),
      ).toEqual([]);
    }
  });
});

describe("sessionIdParamSchema", () => {
  it("nhận mã phiên 22 ký tự base64url", () => {
    expect(errorsOf(sessionIdParamSchema, { id: "A".repeat(22) })).toEqual([]);
  });

  it.each([{ id: "abc" }, { id: "A".repeat(23) }, { id: "!".repeat(22) }, { id: 5 }, {}])(
    "id sai dạng %j → câu về mã phiên (không phải câu giới tính)",
    (input) => {
      expect(errorsOf(sessionIdParamSchema, input)).toEqual([["id", M.sessionIdInvalid]]);
    },
  );
});
