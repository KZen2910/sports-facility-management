import { afterEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import {
  EXPENSE_MESSAGES,
  createBodySchema,
  deleteQuerySchema,
  listQuerySchema,
  monthInAllowedRange,
  noExpenseSchema,
  updateBodySchema,
} from "./expenses.schema";

// admin-analytics TC-1180..TC-1186 (kiểm dữ liệu chi phí, AC-05.4, BR-14)

const messages = (schema: z.ZodType, input: unknown): string[] => {
  const r = schema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const valid = {
  month: "2026-12",
  venueId: 2,
  category: "ELECTRICITY",
  amount: "4500000",
  note: "Hoá đơn EVN",
};
const at = (iso: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });
afterEach(() => vi.useRealTimers());

describe("TC-1180: amount", () => {
  it.each([
    [undefined, EXPENSE_MESSAGES.amountRequired],
    ["", EXPENSE_MESSAGES.amountRequired],
    [0, EXPENSE_MESSAGES.amountRequired],
    [-1, EXPENSE_MESSAGES.amountRequired],
    ["-5", EXPENSE_MESSAGES.amountRequired],
    [1.5, EXPENSE_MESSAGES.amountInteger],
    ["1.5", EXPENSE_MESSAGES.amountInteger],
    ["abc", EXPENSE_MESSAGES.amountInteger],
    [10_000_000_001, EXPENSE_MESSAGES.amountMax],
    ["10000000001", EXPENSE_MESSAGES.amountMax],
  ])("%j → %s", (amount, message) => {
    at("2026-12-14T03:00:00Z");
    expect(messages(createBodySchema, { ...valid, amount })).toEqual([message]);
  });
});

describe("TC-1181: amount biên", () => {
  it.each([1, 10_000_000_000, "1", "10000000000", "4500000", " 4500000 "])(
    "%j hợp lệ",
    (amount) => {
      at("2026-12-14T03:00:00Z");
      const r = createBodySchema.parse({ ...valid, amount });
      expect(typeof r.amount).toBe("bigint");
      expect(r.amount.toString()).toBe(String(amount).trim());
    },
  );
});

describe("TC-1182: month", () => {
  it.each(["2026-13", "2026-00", "12/2026", "1999-12", undefined, 202612, "2026-1"])(
    "%j → Tháng không hợp lệ",
    (month) => {
      at("2026-12-14T03:00:00Z");
      expect(messages(createBodySchema, { ...valid, month })).toEqual(["Tháng không hợp lệ"]);
    },
  );
});

describe("TC-1183: phạm vi tháng theo giờ VN (Q12)", () => {
  it("14/12/2026: 2000-01 hợp lệ, 2027-01 hợp lệ, 2027-02 không", () => {
    at("2026-12-14T03:00:00Z");
    expect(monthInAllowedRange("2000-01", new Date())).toBe(true);
    expect(monthInAllowedRange("2027-01", new Date())).toBe(true);
    expect(monthInAllowedRange("2027-02", new Date())).toBe(false);
    expect(messages(createBodySchema, { ...valid, month: "2027-02" })).toEqual([
      "Tháng không hợp lệ",
    ]);
  });
  it("31/12/2026 23:30 giờ VN (16:30 UTC vẫn tháng 12) → tháng hiện tại là 12/2026", () => {
    at("2026-12-31T16:30:00Z");
    expect(monthInAllowedRange("2027-01", new Date())).toBe(true);
    expect(monthInAllowedRange("2027-02", new Date())).toBe(false);
  });
  it("01/01/2027 00:30 giờ VN (17:30 UTC 31/12) → đã sang tháng 01/2027, cho tới 2027-02", () => {
    at("2026-12-31T17:30:00Z");
    expect(monthInAllowedRange("2027-02", new Date())).toBe(true);
    expect(monthInAllowedRange("2027-03", new Date())).toBe(false);
  });
});

describe("TC-1184: note", () => {
  const parse = (note: unknown) => createBodySchema.safeParse({ ...valid, note });
  it("201 ký tự → lỗi; 200 ký tự hợp lệ", () => {
    at("2026-12-14T03:00:00Z");
    expect(messages(createBodySchema, { ...valid, note: "a".repeat(201) })).toEqual([
      "Ghi chú tối đa 200 ký tự",
    ]);
    expect(parse("a".repeat(200)).success).toBe(true);
  });
  it("rỗng, khoảng trắng → null; cắt khoảng trắng đầu cuối, gộp khoảng trắng giữa", () => {
    at("2026-12-14T03:00:00Z");
    expect(createBodySchema.parse({ ...valid, note: "" }).note).toBeNull();
    expect(createBodySchema.parse({ ...valid, note: "   \n " }).note).toBeNull();
    expect(createBodySchema.parse({ ...valid, note: undefined }).note).toBeNull();
    expect(createBodySchema.parse({ ...valid, note: "  a   b  " }).note).toBe("a b");
  });
  it("khoảng trắng đầu cuối không tính vào độ dài", () => {
    at("2026-12-14T03:00:00Z");
    expect(parse(`  ${"a".repeat(200)}  `).success).toBe(true);
  });
});

describe("T-4: ký tự điều khiển / định dạng trong note", () => {
  it("ZWSP, RLO, NUL, U+00AD, U+FFFF → 'Ghi chú chứa ký tự không hợp lệ'", () => {
    at("2026-12-14T03:00:00Z");
    for (const bad of ["a\u200Bb", "a\u202Eb", "a\u0000b", "a\u00ADb", "a\uFFFFb", "\u0007"]) {
      expect(messages(createBodySchema, { ...valid, note: bad })).toEqual([
        EXPENSE_MESSAGES.noteInvalidChars,
      ]);
    }
    expect(EXPENSE_MESSAGES.noteInvalidChars).toBe("Ghi chú chứa ký tự không hợp lệ");
  });
  it("note chỉ gồm ký tự zero-width không được tính là có ghi chú: Khác vẫn bị từ chối", () => {
    at("2026-12-14T03:00:00Z");
    const r = createBodySchema.safeParse({ ...valid, category: "OTHER", note: "\u200B\u200B" });
    expect(r.success).toBe(false);
    expect(messages(createBodySchema, { ...valid, category: "OTHER", note: "\u200B" })).toEqual([
      EXPENSE_MESSAGES.noteInvalidChars,
    ]);
  });
  it("sửa khoản (PUT) cũng áp dụng; tiếng Việt có dấu và emoji vẫn hợp lệ", () => {
    at("2026-12-14T03:00:00Z");
    const body = { version: 1, category: "ELECTRICITY", amount: "1000" };
    expect(messages(updateBodySchema, { ...body, note: "a\u200Bb" })).toEqual([
      EXPENSE_MESSAGES.noteInvalidChars,
    ]);
    expect(
      createBodySchema.safeParse({ ...valid, note: "Hoá đơn điện tháng 12 \u{1F4A1}" }).success,
    ).toBe(true);
  });
  it("quá 200 ký tự báo độ dài, không báo thêm ký tự", () => {
    at("2026-12-14T03:00:00Z");
    expect(messages(createBodySchema, { ...valid, note: `\u200B${"a".repeat(205)}` })).toEqual([
      EXPENSE_MESSAGES.noteMax,
    ]);
  });
});

describe("TC-1185: category, venueId, Khác cần ghi chú", () => {
  it("OTHER không ghi chú hoặc ghi chú toàn khoảng trắng", () => {
    at("2026-12-14T03:00:00Z");
    for (const note of [undefined, "", "   "]) {
      expect(messages(createBodySchema, { ...valid, category: "OTHER", note })).toEqual([
        EXPENSE_MESSAGES.noteRequiredForOther,
      ]);
    }
    expect(
      createBodySchema.safeParse({ ...valid, category: "OTHER", note: "Phí khác" }).success,
    ).toBe(true);
  });
  it("category sai / thiếu", () => {
    at("2026-12-14T03:00:00Z");
    expect(messages(createBodySchema, { ...valid, category: "FOO" })).toEqual([
      EXPENSE_MESSAGES.categoryRequired,
    ]);
    expect(messages(createBodySchema, { ...valid, category: undefined })).toEqual([
      EXPENSE_MESSAGES.categoryRequired,
    ]);
  });
  it("venueId thiếu / 0 / sai kiểu", () => {
    at("2026-12-14T03:00:00Z");
    for (const venueId of [undefined, 0, "abc", -1, null]) {
      expect(messages(createBodySchema, { ...valid, venueId })).toEqual([
        EXPENSE_MESSAGES.venueRequired,
      ]);
    }
  });
});

describe("TC-1186: sửa / xoá", () => {
  const body = { version: 1, category: "ELECTRICITY", amount: "1000", note: null };
  it("gửi month hoặc venueId khi sửa, hoặc trường lạ → câu immutable", () => {
    expect(messages(updateBodySchema, { ...body, month: "2026-12" })).toEqual([
      EXPENSE_MESSAGES.immutable,
    ]);
    expect(messages(updateBodySchema, { ...body, venueId: 1 })).toEqual([
      EXPENSE_MESSAGES.immutable,
    ]);
    expect(messages(updateBodySchema, { ...body, foo: 1 })).toEqual([EXPENSE_MESSAGES.immutable]);
  });
  it("version thiếu / 0 / không phải số nguyên", () => {
    for (const version of [undefined, 0, 1.5, "1", -1]) {
      expect(messages(updateBodySchema, { ...body, version })).toEqual([
        EXPENSE_MESSAGES.versionInvalid,
      ]);
    }
    expect(updateBodySchema.safeParse(body).success).toBe(true);
  });
  it("DELETE thiếu version → 400; version hợp lệ ép sang số", () => {
    expect(messages(deleteQuerySchema, {})).toEqual([EXPENSE_MESSAGES.versionInvalid]);
    expect(messages(deleteQuerySchema, { version: "0" })).toEqual([
      EXPENSE_MESSAGES.versionInvalid,
    ]);
    expect(messages(deleteQuerySchema, { version: "abc" })).toEqual([
      EXPENSE_MESSAGES.versionInvalid,
    ]);
    expect(deleteQuerySchema.parse({ version: "3" }).version).toBe(3);
  });
  it("noExpenseSchema: month, venueId, trường lạ", () => {
    at("2026-12-14T03:00:00Z");
    expect(noExpenseSchema.safeParse({ month: "2026-12", venueId: 1 }).success).toBe(true);
    expect(noExpenseSchema.safeParse({ month: "2026-12", venueId: "1" }).success).toBe(true);
    expect(noExpenseSchema.safeParse({ month: "2026-12", venueId: 1, x: 1 }).success).toBe(false);
    expect(messages(noExpenseSchema, { month: "2030-01", venueId: 1 })).toEqual([
      "Tháng không hợp lệ",
    ]);
  });
  it("listQuerySchema: month tuỳ chọn, venueId tuỳ chọn", () => {
    expect(listQuerySchema.safeParse({}).success).toBe(true);
    expect(listQuerySchema.safeParse({ month: "2026-13" }).success).toBe(false);
    expect(listQuerySchema.safeParse({ venueId: "abc" }).success).toBe(false);
  });
});
