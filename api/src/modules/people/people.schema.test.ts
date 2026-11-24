import { describe, expect, it } from "vitest";
import {
  PEOPLE_MESSAGES,
  assignVenuesBodySchema,
  createStaffBodySchema,
  customerListQuerySchema,
  customerStatusBodySchema,
  resetPasswordBodySchema,
  staffListQuerySchema,
  staffStatusBodySchema,
} from "./people.schema";

// people TC-005, TC-013, TC-016, TC-024, TC-033, TC-039, TC-044, TC-057, TC-058, TC-064, TC-093
type R = { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } };
const issues = (r: R) => (r.error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
const firstField = (r: R) => issues(r)[0]?.[0];
const UNKNOWN = ["", PEOPLE_MESSAGES.unknownField];
const REASON = "Khách giữ sân hàng loạt";
const valid = { name: "Trần Bình", email: "binh@gmail.com", phone: "0912 345 678", venueIds: [1] };

describe("createStaffBodySchema", () => {
  it("chuẩn hoá email, SĐT; venueIds mặc định []", () => {
    expect(createStaffBodySchema.parse({ ...valid, email: "  Binh@Gmail.COM " })).toEqual({
      ...valid,
      phone: "0912345678",
    });
    expect(createStaffBodySchema.parse({ name: "Ab", email: "a@b.cd" }).venueIds).toEqual([]);
  });

  it.each([
    ["role", "ADMIN"],
    ["role", "STAFF"],
    ["tokenVersion", 5],
    ["passwordHash", "$2a$10$x"],
    ["password", "Abc12345"],
    ["isActive", false],
    ["id", 1],
    ["createdAt", "2026-01-01"],
    ["constructor", 1],
  ])("people TC-016: trường lạ %s → 400 không được phép", (k, v) => {
    expect(issues(createStaffBodySchema.safeParse({ ...valid, [k]: v }))).toContainEqual(UNKNOWN);
  });

  it("people TC-016: __proto__ trong JSON thô → 400", () => {
    const body: unknown = JSON.parse('{"__proto__":{"role":"ADMIN"},"name":"Ab","email":"a@b.cd"}');
    expect(issues(createStaffBodySchema.safeParse(body))).toContainEqual(UNKNOWN);
  });

  it.each([
    [{ name: undefined }, "name", "Vui lòng nhập họ tên"],
    [{ name: "   " }, "name", "Vui lòng nhập họ tên"],
    [{ name: "x".repeat(101) }, "name", "Họ tên cần từ 2 đến 100 ký tự"],
    [{ email: "abc" }, "email", "Email không hợp lệ"],
    [{ email: undefined }, "email", "Vui lòng nhập email"],
    [{ phone: "123" }, "phone", "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"],
    [{ venueIds: "1" }, "venueIds", PEOPLE_MESSAGES.venueIdsInvalid],
    [{ venueIds: null }, "venueIds", PEOPLE_MESSAGES.venueIdsInvalid],
    [{ venueIds: [0] }, "venueIds.0", "Mã không hợp lệ"],
    [{ venueIds: [1.5] }, "venueIds.0", "Mã không hợp lệ"],
    [{ venueIds: [2, 2] }, "venueIds", PEOPLE_MESSAGES.venueIdsDuplicate],
    [
      { venueIds: Array.from({ length: 51 }, (_, i) => i + 1) },
      "venueIds",
      PEOPLE_MESSAGES.venueIdsTooMany,
    ],
  ])("people TC-013: %j → %s", (over, field, message) => {
    expect(issues(createStaffBodySchema.safeParse({ ...valid, ...over }))).toContainEqual([
      field,
      message,
    ]);
  });
});

describe("assignVenues / resetPassword / staffStatus", () => {
  it("people TC-024: venueIds bắt buộc; trường lạ → 400; body mảng → 400", () => {
    expect(firstField(assignVenuesBodySchema.safeParse({}))).toBe("venueIds");
    expect(assignVenuesBodySchema.parse({ venueIds: [] })).toEqual({ venueIds: [] });
    expect(issues(assignVenuesBodySchema.safeParse({ venueIds: [], userId: 1 }))).toContainEqual(
      UNKNOWN,
    );
    expect(issues(assignVenuesBodySchema.safeParse([]))).toEqual([
      ["", PEOPLE_MESSAGES.bodyInvalid],
    ]);
  });

  it("people TC-033: không body / {} / [] → hợp lệ; có trường → 400", () => {
    for (const b of [undefined, {}, [], null, "x"]) {
      expect(resetPasswordBodySchema.safeParse(b).success).toBe(true);
    }
    for (const b of [{ password: "Abc12345" }, { temporaryPassword: "x" }]) {
      expect(issues(resetPasswordBodySchema.safeParse(b))).toContainEqual(UNKNOWN);
    }
  });

  it("people TC-039: isActive chỉ boolean thật; cancelUpcoming / reason là trường lạ", () => {
    for (const v of [undefined, "false", 0, null]) {
      expect(firstField(staffStatusBodySchema.safeParse({ isActive: v }))).toBe("isActive");
    }
    for (const extra of [{ cancelUpcoming: true }, { reason: REASON }, { role: "ADMIN" }]) {
      expect(issues(staffStatusBodySchema.safeParse({ isActive: false, ...extra }))).toContainEqual(
        UNKNOWN,
      );
    }
  });
});

describe("customerStatusBodySchema", () => {
  const parse = (reason: unknown) =>
    customerStatusBodySchema.safeParse({ isActive: false, cancelUpcoming: true, reason });

  it("people TC-057: cancelUpcoming true → reason bắt buộc 5..300, ký tự hợp lệ, chuẩn hoá", () => {
    for (const bad of [undefined, "", "abcd", "x".repeat(301)]) {
      expect(issues(parse(bad))).toEqual([["reason", "Lý do huỷ cần từ 5 đến 300 ký tự"]]);
    }
    for (const bad of ["abcde\u0000", "abcde￿"]) {
      expect(issues(parse(bad))).toEqual([["reason", "Lý do huỷ chứa ký tự không hợp lệ"]]);
    }
    expect(parse("abcde").success).toBe(true);
    expect(parse("x".repeat(300)).success).toBe(true);
    const ok = customerStatusBodySchema.parse({
      isActive: false,
      cancelUpcoming: true,
      reason: "a\nb\tcde",
    });
    expect(ok.reason).toBe("a b cde");
  });

  it("people TC-058: mở lại kèm huỷ → 400 cancelUpcoming; chỉ boolean; reason thừa vẫn kiểm định dạng", () => {
    expect(
      issues(
        customerStatusBodySchema.safeParse({
          isActive: true,
          cancelUpcoming: true,
          reason: REASON,
        }),
      ),
    ).toEqual([["cancelUpcoming", PEOPLE_MESSAGES.cancelOnlyWhenDeactivating]]);
    for (const v of ["true", 1]) {
      const r = customerStatusBodySchema.safeParse({
        isActive: false,
        cancelUpcoming: v,
        reason: REASON,
      });
      expect(firstField(r)).toBe("cancelUpcoming");
    }
    expect(
      customerStatusBodySchema.safeParse({ isActive: true, cancelUpcoming: false }).success,
    ).toBe(true);
    expect(firstField(customerStatusBodySchema.safeParse({ isActive: false, reason: "abc" }))).toBe(
      "reason",
    );
  });

  it("people TC-064: reason hợp lệ không kèm huỷ → nhận (service bỏ qua); cancelUpcoming mặc định false", () => {
    expect(customerStatusBodySchema.parse({ isActive: false, reason: REASON })).toEqual({
      isActive: false,
      cancelUpcoming: false,
      reason: REASON,
    });
  });
});

describe("query (TL-10: không strict)", () => {
  it("people TC-005, TC-044: tham số sai → lỗi đúng trường; tham số lạ bị bỏ", () => {
    for (const q of ["a", " a ", "  ", "x".repeat(101)]) {
      expect(firstField(staffListQuerySchema.safeParse({ q }))).toBe("q");
    }
    for (const status of ["abc", "active", "", ["ACTIVE", "INACTIVE"]]) {
      expect(firstField(staffListQuerySchema.safeParse({ status }))).toBe("status");
    }
    for (const venueId of ["0", "abc", "2147483648"]) {
      expect(firstField(staffListQuerySchema.safeParse({ venueId }))).toBe("venueId");
    }
    for (const page of ["0", "-1", "1.5", "abc", "1001"]) {
      expect(firstField(staffListQuerySchema.safeParse({ page }))).toBe("page");
    }
    for (const sort of ["abc", "created_asc", ""]) {
      expect(firstField(customerListQuerySchema.safeParse({ sort }))).toBe("sort");
    }
    expect(customerListQuerySchema.parse({ venueId: "1", foo: "bar" })).toEqual({
      sort: "created_desc",
      page: 1,
    });
    expect(staffListQuerySchema.parse({ page: "1000" }).page).toBe(1000);
  });
});
